import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { logger } from '../../config/logger';
import { CartRepository } from '../cart/cart.repository';
import { CheckoutSessionModel, type CheckoutSessionDocument } from '../checkout/checkout.model';
import { CheckoutRepository } from '../checkout/checkout.repository';
import { CheckoutService, mapCheckout } from '../checkout/checkout.service';
import type { OrderDocument } from '../orders/order.model';
import { OrderModel } from '../orders/order.model';
import { OrderRepository } from '../orders/order.repository';
import {
  claimProductInventory,
  inventoryKeyForLine,
  restoreProductInventory,
} from '../products/product-inventory';
import { enqueueWatchProductEval } from '../watches/watch-queue';
import type { PaymentDocument, PaymentMethod } from './payment.model';
import { PaymentModel } from './payment.model';
import { PaymentRepository } from './payment.repository';
import { createCheckoutPaymentProvider } from './providers/create-payment-provider';
import {
  createOrderNumber,
  createTransactionId,
} from './providers/mock-payment.provider';
import type { PaymentProcessInput, PaymentProvider } from './providers/payment-provider';

const BUSINESS_NAME = 'One Place';
const PROCESSING_STALE_MS = 45_000;
const HEARTBEAT_MS = 10_000;

export interface PaymentDto {
  id: string;
  checkoutSessionId: string;
  orderId?: string;
  method: PaymentMethod;
  status: string;
  amount: number;
  currency: string;
  transactionId: string;
  providerReference: string;
  expiresAt: string;
  failureCode?: string;
  failureReason?: string;
  cardBrand?: string;
  cardLast4?: string;
  mobileWallet?: string;
  receipt?: PaymentDocument['receipt'];
  createdAt: string;
}

function mapPayment(payment: PaymentDocument): PaymentDto {
  return {
    id: payment._id.toString(),
    checkoutSessionId: payment.checkoutSessionId.toString(),
    orderId: payment.orderId ? payment.orderId.toString() : undefined,
    method: payment.method,
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    transactionId: payment.transactionId,
    providerReference: payment.providerReference,
    expiresAt: payment.expiresAt.toISOString(),
    failureCode: payment.failureCode,
    failureReason: payment.failureReason,
    cardBrand: payment.cardBrand,
    cardLast4: payment.cardLast4,
    mobileWallet: payment.mobileWallet,
    receipt: payment.receipt,
    createdAt: payment.createdAt.toISOString(),
  };
}

function mapOrderBrief(order: OrderDocument) {
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    total: order.total,
    currency: order.currency,
    createdAt: order.createdAt.toISOString(),
  };
}

function startProcessingHeartbeat(paymentId: Types.ObjectId): ReturnType<typeof setInterval> {
  return setInterval(() => {
    void PaymentModel.updateOne(
      { _id: paymentId, status: 'processing' },
      { $set: { processingHeartbeatAt: new Date() } },
    ).exec();
  }, HEARTBEAT_MS);
}

async function takeOverStaleProcessing(paymentId: Types.ObjectId): Promise<PaymentDocument | null> {
  const cutoff = new Date(Date.now() - PROCESSING_STALE_MS);
  return PaymentModel.findOneAndUpdate(
    {
      _id: paymentId,
      status: 'processing',
      $or: [
        { processingHeartbeatAt: { $exists: false } },
        { processingHeartbeatAt: { $lte: cutoff } },
      ],
    },
    { $set: { processingHeartbeatAt: new Date() } },
    { new: true },
  ).exec();
}

function buildReceipt(
  payment: PaymentDocument,
  checkout: CheckoutSessionDocument,
  orderNumber: string,
  issuedAt = new Date(),
): NonNullable<PaymentDocument['receipt']> {
  return {
    issuedAt,
    businessName: BUSINESS_NAME,
    orderNumber,
    lines: checkout.items.map((item) => ({
      title: item.title,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      selectedOptions: item.selectedOptions ?? [],
    })),
    subtotal: checkout.subtotal,
    total: checkout.total,
    paymentMethod: payment.method,
    paymentStatus: 'succeeded',
  };
}

export class PaymentService {
  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly checkoutService: CheckoutService,
    private readonly checkoutRepository: CheckoutRepository,
    private readonly orderRepository: OrderRepository,
    private readonly cartRepository: CartRepository,
    private readonly paymentProvider: PaymentProvider = createCheckoutPaymentProvider(),
  ) {}

  async initialize(
    buyerId: string,
    checkoutSessionId: string,
    method: PaymentMethod,
    idempotencyKey: string,
  ): Promise<{ payment: PaymentDto; checkout: ReturnType<typeof mapCheckout> }> {
    const checkout = await this.checkoutService.requireOwnedOpen(buyerId, checkoutSessionId);

    const existingByKey = await this.paymentRepository.findByIdempotencyKey(idempotencyKey);
    if (existingByKey) {
      if (String(existingByKey.buyerId) !== buyerId) {
        throw new AppError('Invalid payment request.', 409, 'IDEMPOTENCY_CONFLICT');
      }
      if (String(existingByKey.checkoutSessionId) !== checkoutSessionId) {
        throw new AppError('Invalid payment request.', 409, 'IDEMPOTENCY_CONFLICT');
      }
      if (existingByKey.method !== method) {
        throw new AppError('Invalid payment request.', 409, 'IDEMPOTENCY_CONFLICT');
      }
      return {
        payment: mapPayment(existingByKey),
        checkout: mapCheckout(checkout),
      };
    }

    const existingOpen = await this.paymentRepository.findLatestByCheckout(checkoutSessionId);
    if (
      existingOpen &&
      (existingOpen.status === 'pending' || existingOpen.status === 'processing') &&
      existingOpen.expiresAt.getTime() > Date.now()
    ) {
      return {
        payment: mapPayment(existingOpen),
        checkout: mapCheckout(checkout),
      };
    }
    if (existingOpen?.status === 'succeeded' && existingOpen.orderId) {
      throw new AppError('This checkout has already been paid.', 409, 'ALREADY_PAID');
    }

    const transactionId = createTransactionId();
    const init = await this.paymentProvider.initialize({
      amount: checkout.total,
      currency: checkout.currency,
      method,
      transactionId,
      idempotencyKey,
      buyerId,
      checkoutSessionId,
    });

    try {
      const payment = await this.paymentRepository.create({
        checkoutSessionId: checkout._id as Types.ObjectId,
        buyerId: new Types.ObjectId(buyerId),
        method,
        provider: init.provider,
        status: 'pending',
        amount: checkout.total,
        currency: checkout.currency,
        transactionId,
        providerReference: init.providerReference,
        idempotencyKey,
        expiresAt: init.expiresAt,
      });

      checkout.paymentId = payment._id as Types.ObjectId;
      await this.checkoutRepository.save(checkout);

      return { payment: mapPayment(payment), checkout: mapCheckout(checkout) };
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000) {
        const again = await this.paymentRepository.findByIdempotencyKey(idempotencyKey);
        if (again && String(again.buyerId) === buyerId) {
          return { payment: mapPayment(again), checkout: mapCheckout(checkout) };
        }
        const openAgain = await this.paymentRepository.findLatestByCheckout(checkoutSessionId);
        if (
          openAgain &&
          String(openAgain.buyerId) === buyerId &&
          (openAgain.status === 'pending' || openAgain.status === 'processing')
        ) {
          return { payment: mapPayment(openAgain), checkout: mapCheckout(checkout) };
        }
      }
      throw error;
    }
  }

  async process(
    buyerId: string,
    paymentId: string,
    input: PaymentProcessInput,
  ): Promise<{ payment: PaymentDto; order?: ReturnType<typeof mapOrderBrief> }> {
    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment || String(payment.buyerId) !== buyerId) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }

    if (payment.status === 'succeeded') {
      const order = payment.orderId
        ? await this.orderRepository.findById(String(payment.orderId))
        : await this.orderRepository.findByCheckoutSessionId(String(payment.checkoutSessionId));
      return {
        payment: mapPayment(payment),
        order: order ? mapOrderBrief(order) : undefined,
      };
    }

    if (['failed', 'cancelled', 'expired'].includes(payment.status)) {
      throw new AppError(
        payment.failureReason ?? 'This payment can no longer be processed.',
        409,
        'PAYMENT_NOT_PROCESSABLE',
      );
    }

    if (payment.status !== 'processing' && payment.expiresAt.getTime() <= Date.now()) {
      payment.status = 'expired';
      payment.failureCode = 'PAYMENT_EXPIRED';
      payment.failureReason = 'This payment session has expired. Please try again.';
      await this.paymentRepository.save(payment);
      throw new AppError(payment.failureReason, 409, 'PAYMENT_EXPIRED');
    }

    if (input.method !== payment.method) {
      throw new AppError('Payment method mismatch.', 400, 'PAYMENT_METHOD_MISMATCH');
    }

    const checkout = await this.checkoutService.requireOwnedSession(
      buyerId,
      String(payment.checkoutSessionId),
    );

    if (payment.status !== 'processing' && checkout.status !== 'open') {
      throw new AppError(
        checkout.status === 'expired'
          ? 'Checkout session has expired.'
          : 'Checkout session is no longer available.',
        409,
        checkout.status === 'expired' ? 'CHECKOUT_EXPIRED' : 'CHECKOUT_NOT_OPEN',
      );
    }

    if (payment.amount !== checkout.total) {
      logger.error('Payment amount mismatch blocked.', {
        paymentId: payment._id.toString(),
        paymentAmount: payment.amount,
        checkoutTotal: checkout.total,
      });
      throw new AppError('Payment amount mismatch.', 409, 'AMOUNT_MISMATCH');
    }

    if (payment.status === 'processing') {
      const recovered = await this.recoverStaleProcessing(payment, checkout);
      if (recovered.completed) {
        return recovered.result;
      }
      Object.assign(payment, recovered.payment.toObject());
    } else {
      // Claim processing atomically to prevent double-submit races.
      const claimed = await PaymentModel.findOneAndUpdate(
        { _id: payment._id, status: 'pending' },
        { $set: { status: 'processing', processingHeartbeatAt: new Date() } },
        { new: true },
      ).exec();
      if (!claimed) {
        const latest = await this.paymentRepository.findById(paymentId);
        if (latest?.status === 'succeeded') {
          const order = latest.orderId
            ? await this.orderRepository.findById(String(latest.orderId))
            : await this.orderRepository.findByCheckoutSessionId(String(latest.checkoutSessionId));
          return {
            payment: mapPayment(latest),
            order: order ? mapOrderBrief(order) : undefined,
          };
        }
        throw new AppError('Payment is already being processed.', 409, 'PAYMENT_IN_PROGRESS');
      }
      Object.assign(payment, claimed.toObject());
    }

    const heartbeat = startProcessingHeartbeat(payment._id as Types.ObjectId);
    const skipClaimAndProvider = Boolean(payment.providerAuthorizedAt);

    try {
    const existingOrder = await this.orderRepository.findByCheckoutSessionId(String(checkout._id));
    if (existingOrder) {
      if (String(existingOrder.paymentId) === String(payment._id)) {
        payment.status = 'succeeded';
        payment.processedAt = new Date();
        payment.orderId = existingOrder._id as Types.ObjectId;
        if (!payment.receipt) {
          payment.receipt = buildReceipt(payment, checkout, existingOrder.orderNumber);
        }
        await this.paymentRepository.save(payment);
        return { payment: mapPayment(payment), order: mapOrderBrief(existingOrder) };
      }
      for (const item of payment.claimedInventory ?? []) {
        await restoreProductInventory(item.productId, item.quantity, item.variantKey ?? '');
        enqueueWatchProductEval(String(item.productId));
      }
      payment.claimedInventory = [];
      payment.status = 'failed';
      payment.failureCode = 'CHECKOUT_ALREADY_COMPLETED';
      payment.failureReason = 'This checkout was already completed.';
      payment.processedAt = new Date();
      await this.paymentRepository.save(payment);
      return { payment: mapPayment(payment) };
    }

    const claimedItems: Array<{ productId: Types.ObjectId; quantity: number; variantKey: string }> = [];
    let restored = false;
    const restoreClaimed = async (): Promise<void> => {
      if (restored) return;
      restored = true;
      const items = claimedItems.length ? claimedItems : (payment.claimedInventory ?? []);
      for (const claimedItem of items) {
        await restoreProductInventory(claimedItem.productId, claimedItem.quantity, claimedItem.variantKey);
        enqueueWatchProductEval(String(claimedItem.productId));
      }
      payment.claimedInventory = [];
    };

    // Claim first so a failed authorization never charges a buyer for unavailable stock,
    // and a provider failure always restores the units held for this attempt.
    try {
      if (!skipClaimAndProvider && payment.expiresAt.getTime() <= Date.now()) {
        await restoreClaimed();
        payment.status = 'expired';
        payment.failureCode = 'PAYMENT_EXPIRED';
        payment.failureReason = 'This payment session has expired. Please try again.';
        payment.processedAt = new Date();
        await this.paymentRepository.save(payment);
        throw new AppError(payment.failureReason, 409, 'PAYMENT_EXPIRED');
      }
      if (!skipClaimAndProvider && checkout.status !== 'open') {
        await restoreClaimed();
        payment.status = 'failed';
        payment.failureCode = 'CHECKOUT_NOT_OPEN';
        payment.failureReason = 'Checkout session is no longer available.';
        payment.processedAt = new Date();
        await this.paymentRepository.save(payment);
        throw new AppError(payment.failureReason, 409, 'CHECKOUT_NOT_OPEN');
      }
      if (skipClaimAndProvider) {
        claimedItems.push(...(payment.claimedInventory ?? []));
      } else {
      for (const item of checkout.items) {
        const variantKey = inventoryKeyForLine(item);
        const claimedProduct = await claimProductInventory(
          item.productId,
          item.quantity,
          variantKey,
        );
        if (!claimedProduct) {
          await restoreClaimed();
          payment.status = 'failed';
          payment.failureCode = 'PRODUCT_UNAVAILABLE';
          payment.failureReason = 'One or more items are no longer available.';
          payment.processedAt = new Date();
          payment.claimedInventory = [];
          await this.paymentRepository.save(payment);
          return { payment: mapPayment(payment) };
        }
        claimedItems.push({
          productId: item.productId,
          quantity: item.quantity,
          variantKey,
        });
      }
      payment.claimedInventory = claimedItems;
      await this.paymentRepository.save(payment);
      }

      const racedOrder = await this.orderRepository.findByCheckoutSessionId(String(checkout._id));
      if (racedOrder) {
        if (String(racedOrder.paymentId) === String(payment._id)) {
          payment.status = 'succeeded';
          payment.processedAt = new Date();
          payment.orderId = racedOrder._id as Types.ObjectId;
          if (!payment.receipt) {
            payment.receipt = buildReceipt(payment, checkout, racedOrder.orderNumber);
          }
          await this.paymentRepository.save(payment);
          return { payment: mapPayment(payment), order: mapOrderBrief(racedOrder) };
        }
        await restoreClaimed();
        payment.status = 'failed';
        payment.failureCode = 'CHECKOUT_ALREADY_COMPLETED';
        payment.failureReason = 'This checkout was already completed.';
        payment.processedAt = new Date();
        await this.paymentRepository.save(payment);
        return { payment: mapPayment(payment) };
      }

      const outcome = skipClaimAndProvider
        ? ({ outcome: 'succeeded' } as const)
        : await this.paymentProvider.process({
            amount: payment.amount,
            currency: payment.currency,
            transactionId: payment.transactionId,
            providerReference: payment.providerReference,
            input,
            expiresAt: payment.expiresAt,
          });

      if (outcome.outcome !== 'succeeded') {
        await restoreClaimed();
        payment.status =
          outcome.outcome === 'cancelled'
            ? 'cancelled'
            : outcome.outcome === 'expired'
              ? 'expired'
              : 'failed';
        payment.failureCode = outcome.failureCode;
        payment.failureReason = outcome.failureReason;
        payment.processedAt = new Date();
        payment.claimedInventory = [];
        await this.paymentRepository.save(payment);
        return { payment: mapPayment(payment) };
      }

      if (!skipClaimAndProvider) {
        payment.providerAuthorizedAt = new Date();
        if ('cardBrand' in outcome && outcome.cardBrand) payment.cardBrand = outcome.cardBrand;
        if ('cardLast4' in outcome && outcome.cardLast4) payment.cardLast4 = outcome.cardLast4;
        if ('mobileWallet' in outcome && outcome.mobileWallet) payment.mobileWallet = outcome.mobileWallet;
        await this.paymentRepository.save(payment);
      }

      const now = new Date();
      let order: OrderDocument | null = null;
      let createdOrderForThisPayment = false;
      try {
        order = await this.orderRepository.create({
          orderNumber: createOrderNumber(),
          buyerId: checkout.buyerId,
          sellerId: checkout.sellerId,
          items: checkout.items,
          delivery: checkout.delivery,
          subtotal: checkout.subtotal,
          total: checkout.total,
          currency: checkout.currency,
          paymentMethod: payment.method,
          paymentStatus: 'succeeded',
          paymentId: payment._id as Types.ObjectId,
          transactionId: payment.transactionId,
          checkoutSessionId: checkout._id as Types.ObjectId,
          status: 'confirmed',
          statusHistory: [
            { status: 'pending', at: payment.createdAt },
            { status: 'confirmed', at: now, note: 'Payment confirmed' },
          ],
        });
        createdOrderForThisPayment = true;
      } catch (error: unknown) {
        const code = (error as { code?: number })?.code;
        if (code === 11000) {
          order = await this.orderRepository.findByCheckoutSessionId(String(checkout._id));
          if (order && String(order.paymentId) !== String(payment._id)) {
            // Another payment already created the authoritative order.
            await restoreClaimed();
            payment.status = 'failed';
            payment.failureCode = 'CHECKOUT_ALREADY_COMPLETED';
            payment.failureReason = 'This checkout was already completed.';
            payment.processedAt = new Date();
            await this.paymentRepository.save(payment);
            return { payment: mapPayment(payment) };
          }
        } else {
          await restoreClaimed();
          throw error;
        }
      }

      if (!order) {
        await restoreClaimed();
        throw new AppError('Failed to create order.', 500, 'ORDER_CREATE_FAILED');
      }

      payment.status = 'succeeded';
      payment.processedAt = now;
      payment.orderId = order._id as Types.ObjectId;
      if ('cardBrand' in outcome && outcome.cardBrand) payment.cardBrand = outcome.cardBrand;
      if ('cardLast4' in outcome && outcome.cardLast4) payment.cardLast4 = outcome.cardLast4;
      if ('mobileWallet' in outcome && outcome.mobileWallet) payment.mobileWallet = outcome.mobileWallet;
      payment.receipt = buildReceipt(payment, checkout, order.orderNumber, now);
      await this.paymentRepository.save(payment);

      const completedCheckout = await CheckoutSessionModel.findOneAndUpdate(
        { _id: checkout._id, status: { $in: ['open', 'expired'] } },
        {
          $set: {
            status: 'completed',
            orderId: order._id,
            paymentId: payment._id,
          },
        },
        { new: true },
      ).exec();

      if (!completedCheckout) {
        const authoritativeOrder = await this.orderRepository.findByCheckoutSessionId(
          String(checkout._id),
        );

        // Never delete/restock another payment's winning order.
        if (
          authoritativeOrder &&
          String(authoritativeOrder.paymentId) !== String(payment._id)
        ) {
          await restoreClaimed();
          payment.status = 'failed';
          payment.failureCode = 'CHECKOUT_ALREADY_COMPLETED';
          payment.failureReason = 'This checkout was already completed.';
          payment.processedAt = new Date();
          payment.orderId = undefined;
          payment.receipt = undefined;
          await this.paymentRepository.save(payment);
          return { payment: mapPayment(payment) };
        }

        // Only clean up an orphan order created by this payment attempt.
        if (createdOrderForThisPayment && order && String(order.paymentId) === String(payment._id)) {
          await restoreClaimed();
          await OrderModel.deleteOne({ _id: order._id }).exec();
        }

        payment.status = 'failed';
        payment.failureCode = 'CHECKOUT_ALREADY_COMPLETED';
        payment.failureReason = 'This checkout was already completed.';
        payment.processedAt = new Date();
        payment.orderId = undefined;
        payment.receipt = undefined;
        await this.paymentRepository.save(payment);
        return { payment: mapPayment(payment) };
      }

      if (checkout.source === 'cart') {
        await this.cartRepository.clear(buyerId);
      }

      return { payment: mapPayment(payment), order: mapOrderBrief(order) };
    } catch (error: unknown) {
      await restoreClaimed();
      const latest = await this.paymentRepository.findById(paymentId);
      if (latest && latest.status === 'processing') {
        latest.status = 'failed';
        latest.failureCode = 'ORDER_CREATE_FAILED';
        latest.failureReason = 'Payment could not be completed. Please try again.';
        latest.processedAt = new Date();
        await this.paymentRepository.save(latest);
      }
      throw error;
    }
    } finally {
      clearInterval(heartbeat);
    }
  }

  async cancel(buyerId: string, paymentId: string): Promise<PaymentDto> {
    if (!Types.ObjectId.isValid(paymentId)) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }

    const cancelled = await PaymentModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(paymentId),
        buyerId: new Types.ObjectId(buyerId),
        status: 'pending',
      },
      {
        $set: {
          status: 'cancelled',
          failureCode: 'PAYMENT_CANCELLED',
          failureReason: 'Payment was cancelled.',
          processedAt: new Date(),
        },
      },
      { new: true },
    ).exec();

    if (cancelled) {
      return mapPayment(cancelled);
    }

    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment || String(payment.buyerId) !== buyerId) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }
    if (payment.status === 'succeeded') {
      throw new AppError('Paid transactions cannot be cancelled.', 409, 'ALREADY_PAID');
    }
    if (payment.status === 'processing') {
      throw new AppError('Payment is already being processed.', 409, 'PAYMENT_IN_PROGRESS');
    }
    if (['cancelled', 'expired', 'failed'].includes(payment.status)) {
      return mapPayment(payment);
    }
    throw new AppError('This payment can no longer be cancelled.', 409, 'PAYMENT_NOT_CANCELLABLE');
  }

  private async recoverStaleProcessing(
    payment: PaymentDocument,
    checkout: CheckoutSessionDocument,
  ): Promise<
    | { completed: true; result: { payment: PaymentDto; order?: ReturnType<typeof mapOrderBrief> } }
    | { completed: false; payment: PaymentDocument }
  > {
    const existingOrder = await this.orderRepository.findByCheckoutSessionId(String(checkout._id));
    if (existingOrder && String(existingOrder.paymentId) === String(payment._id)) {
      payment.status = 'succeeded';
      payment.processedAt = new Date();
      payment.orderId = existingOrder._id as Types.ObjectId;
      if (!payment.receipt) {
        payment.receipt = buildReceipt(payment, checkout, existingOrder.orderNumber);
      }
      await this.paymentRepository.save(payment);
      return {
        completed: true,
        result: { payment: mapPayment(payment), order: mapOrderBrief(existingOrder) },
      };
    }

    const taken = await takeOverStaleProcessing(payment._id as Types.ObjectId);
    if (!taken) {
      throw new AppError('Payment is already being processed.', 409, 'PAYMENT_IN_PROGRESS');
    }

    const restoreTaken = async (): Promise<void> => {
      for (const item of taken.claimedInventory ?? []) {
        await restoreProductInventory(item.productId, item.quantity, item.variantKey ?? '');
        enqueueWatchProductEval(String(item.productId));
      }
      taken.claimedInventory = [];
    };

    if (existingOrder) {
      await restoreTaken();
      taken.status = 'failed';
      taken.failureCode = 'CHECKOUT_ALREADY_COMPLETED';
      taken.failureReason = 'This checkout was already completed.';
      taken.processedAt = new Date();
      await this.paymentRepository.save(taken);
      return { completed: true, result: { payment: mapPayment(taken) } };
    }

    if (taken.providerAuthorizedAt) {
      logger.warn('Resuming stale processing payment after recorded authorization.', {
        paymentId: taken._id.toString(),
      });
      return { completed: false, payment: taken };
    }

    if (taken.claimedInventory?.length) {
      await restoreTaken();
      taken.status = 'failed';
      taken.failureCode = 'PAYMENT_INTERRUPTED';
      taken.failureReason = 'Payment was interrupted before it could be completed. Please try again.';
      taken.processedAt = new Date();
      await this.paymentRepository.save(taken);
      logger.warn('Stale processing payment restored and marked failed.', {
        paymentId: taken._id.toString(),
      });
      return { completed: true, result: { payment: mapPayment(taken) } };
    }

    return { completed: false, payment: taken };
  }

  async getStatus(buyerId: string, paymentId: string): Promise<PaymentDto> {
    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment || String(payment.buyerId) !== buyerId) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }
    if (
      payment.status === 'pending' &&
      payment.expiresAt.getTime() <= Date.now()
    ) {
      payment.status = 'expired';
      payment.failureCode = 'PAYMENT_EXPIRED';
      payment.failureReason = 'This payment session has expired. Please try again.';
      await this.paymentRepository.save(payment);
    }
    return mapPayment(payment);
  }

  async getReceipt(buyerId: string, paymentId: string): Promise<NonNullable<PaymentDocument['receipt']>> {
    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment || String(payment.buyerId) !== buyerId) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }
    if (payment.status !== 'succeeded' || !payment.receipt) {
      throw new AppError('Receipt is not available yet.', 409, 'RECEIPT_UNAVAILABLE');
    }
    return payment.receipt;
  }
}

export { mapPayment };
