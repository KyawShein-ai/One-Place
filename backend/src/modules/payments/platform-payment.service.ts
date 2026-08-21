import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { PlatformPaymentModel, type PlatformPaymentDocument } from '../payments/platform-payment.model';
import { createCheckoutPaymentProvider } from '../payments/providers/create-payment-provider';
import { createTransactionId } from '../payments/providers/mock-payment.provider';
import type {
  PaymentProcessInput,
  PaymentProvider,
  PaymentProviderMethod,
} from '../payments/providers/payment-provider';
import { RevenueTransactionModel } from '../revenue/revenue.model';
import type { PlatformPaymentPurpose } from '../payments/platform-payment.model';

export interface PlatformPaymentDto {
  id: string;
  purpose: PlatformPaymentPurpose;
  purposeId: string;
  method: string;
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
  createdAt: string;
}

function mapPayment(doc: PlatformPaymentDocument): PlatformPaymentDto {
  return {
    id: doc._id.toString(),
    purpose: doc.purpose,
    purposeId: doc.purposeId.toString(),
    method: doc.method,
    status: doc.status,
    amount: doc.amount,
    currency: doc.currency,
    transactionId: doc.transactionId,
    providerReference: doc.providerReference,
    expiresAt: doc.expiresAt.toISOString(),
    failureCode: doc.failureCode,
    failureReason: doc.failureReason,
    cardBrand: doc.cardBrand,
    cardLast4: doc.cardLast4,
    mobileWallet: doc.mobileWallet,
    createdAt: doc.createdAt.toISOString(),
  };
}

export class PlatformPaymentService {
  constructor(
    private readonly paymentProvider: PaymentProvider = createCheckoutPaymentProvider(),
  ) {}

  async initialize(input: {
    userId: string;
    purpose: PlatformPaymentPurpose;
    purposeId: string;
    amount: number;
    currency: string;
    method: PaymentProviderMethod;
    idempotencyKey: string;
  }): Promise<PlatformPaymentDto> {
    const existingByKey = await PlatformPaymentModel.findOne({
      idempotencyKey: input.idempotencyKey,
    }).exec();
    if (existingByKey) {
      if (String(existingByKey.userId) !== input.userId) {
        throw new AppError('Invalid payment request.', 409, 'IDEMPOTENCY_CONFLICT');
      }
      return mapPayment(existingByKey);
    }

    const open = await PlatformPaymentModel.findOne({
      purpose: input.purpose,
      purposeId: new Types.ObjectId(input.purposeId),
      status: { $in: ['pending', 'processing'] },
      expiresAt: { $gt: new Date() },
    }).exec();
    if (open) {
      if (String(open.userId) !== input.userId) {
        throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
      }
      return mapPayment(open);
    }

    const transactionId = createTransactionId();
    const init = await this.paymentProvider.initialize({
      amount: input.amount,
      currency: input.currency,
      method: input.method,
      transactionId,
      idempotencyKey: input.idempotencyKey,
      buyerId: input.userId,
      checkoutSessionId: input.purposeId,
    });

    try {
      const payment = await PlatformPaymentModel.create({
        purpose: input.purpose,
        purposeId: new Types.ObjectId(input.purposeId),
        userId: new Types.ObjectId(input.userId),
        method: input.method,
        provider: init.provider,
        status: 'pending',
        amount: input.amount,
        currency: input.currency,
        transactionId,
        providerReference: init.providerReference,
        idempotencyKey: input.idempotencyKey,
        expiresAt: init.expiresAt,
      });
      return mapPayment(payment);
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000) {
        const again = await PlatformPaymentModel.findOne({
          idempotencyKey: input.idempotencyKey,
        }).exec();
        if (again && String(again.userId) === input.userId) {
          return mapPayment(again);
        }
      }
      throw error;
    }
  }

  async process(
    userId: string,
    paymentId: string,
    input: PaymentProcessInput,
    onSuccess: (payment: PlatformPaymentDocument) => Promise<void>,
  ): Promise<PlatformPaymentDto> {
    const payment = await PlatformPaymentModel.findById(paymentId).exec();
    if (!payment || String(payment.userId) !== userId) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }

    if (payment.status === 'succeeded') {
      return mapPayment(payment);
    }
    if (payment.status === 'processing') {
      throw new AppError('Payment is already being processed.', 409, 'PAYMENT_IN_PROGRESS');
    }
    if (['failed', 'cancelled', 'expired'].includes(payment.status)) {
      throw new AppError(
        payment.failureReason ?? 'This payment can no longer be processed.',
        409,
        'PAYMENT_NOT_PROCESSABLE',
      );
    }
    if (payment.expiresAt.getTime() <= Date.now()) {
      payment.status = 'expired';
      payment.failureCode = 'PAYMENT_EXPIRED';
      payment.failureReason = 'This payment session has expired. Please try again.';
      await payment.save();
      throw new AppError(payment.failureReason, 409, 'PAYMENT_EXPIRED');
    }
    if (input.method !== payment.method) {
      throw new AppError('Payment method mismatch.', 400, 'PAYMENT_METHOD_MISMATCH');
    }

    const claimed = await PlatformPaymentModel.findOneAndUpdate(
      { _id: payment._id, status: 'pending' },
      { $set: { status: 'processing' } },
      { returnDocument: 'after' },
    ).exec();
    if (!claimed) {
      const latest = await PlatformPaymentModel.findById(paymentId).exec();
      if (latest?.status === 'succeeded') return mapPayment(latest);
      throw new AppError('Payment is already being processed.', 409, 'PAYMENT_IN_PROGRESS');
    }

    const outcome = await this.paymentProvider.process({
      amount: claimed.amount,
      currency: claimed.currency,
      transactionId: claimed.transactionId,
      providerReference: claimed.providerReference,
      input,
      expiresAt: claimed.expiresAt,
    });

    if (outcome.outcome !== 'succeeded') {
      claimed.status =
        outcome.outcome === 'cancelled'
          ? 'cancelled'
          : outcome.outcome === 'expired'
            ? 'expired'
            : 'failed';
      claimed.failureCode = outcome.failureCode;
      claimed.failureReason = outcome.failureReason;
      claimed.processedAt = new Date();
      await claimed.save();
      return mapPayment(claimed);
    }

    claimed.status = 'succeeded';
    claimed.processedAt = new Date();
    if (outcome.cardBrand) claimed.cardBrand = outcome.cardBrand;
    if (outcome.cardLast4) claimed.cardLast4 = outcome.cardLast4;
    if (outcome.mobileWallet) claimed.mobileWallet = outcome.mobileWallet;
    await claimed.save();

    // Activation after provider success — payment stays succeeded for audit.
    // onSuccess + revenue recognition must be idempotent (unique paymentId).
    await onSuccess(claimed);
    await this.recognizeRevenue(claimed);

    return mapPayment(claimed);
  }

  async cancel(userId: string, paymentId: string): Promise<PlatformPaymentDto> {
    const cancelled = await PlatformPaymentModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(paymentId),
        userId: new Types.ObjectId(userId),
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
      { returnDocument: 'after' },
    ).exec();

    if (cancelled) return mapPayment(cancelled);

    const payment = await PlatformPaymentModel.findById(paymentId).exec();
    if (!payment || String(payment.userId) !== userId) {
      throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
    }
    if (payment.status === 'succeeded') {
      throw new AppError('Paid transactions cannot be cancelled.', 409, 'ALREADY_PAID');
    }
    if (['cancelled', 'expired', 'failed'].includes(payment.status)) {
      return mapPayment(payment);
    }
    throw new AppError('This payment can no longer be cancelled.', 409, 'PAYMENT_NOT_CANCELLABLE');
  }

  private async recognizeRevenue(payment: PlatformPaymentDocument): Promise<void> {
    try {
      await RevenueTransactionModel.create({
        source: payment.purpose,
        sourceId: payment.purposeId,
        paymentId: payment._id,
        userId: payment.userId,
        amount: payment.amount,
        currency: payment.currency,
        transactionId: payment.transactionId,
        status: 'recognized',
        recognizedAt: payment.processedAt ?? new Date(),
      });
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000) {
        return; // duplicate paymentId / transactionId — already recognized
      }
      throw error;
    }
  }
}

export { mapPayment as mapPlatformPayment };
