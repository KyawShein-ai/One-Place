import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import type { OrderDocument, OrderStatus } from './order.model';
import { OrderRepository } from './order.repository';
import { PaymentRepository } from '../payments/payment.repository';
import { inventoryKeyForLine, restoreProductInventory } from '../products/product-inventory';
import { enqueueWatchProductEval } from '../watches/watch-queue';
import type { SelectedOption } from '../products/product-options';
import { UserModel } from '../users/user.model';

const SELLER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

// Shipped is excluded: cancellation after ship would restore inventory without a
// refund path and breaks fulfillment integrity. Use seller/ops flows for post-ship disputes.
const BUYER_CANCELLABLE: OrderStatus[] = ['pending', 'confirmed', 'processing'];

function canBuyerCancel(status: OrderStatus): boolean {
  return BUYER_CANCELLABLE.includes(status);
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  buyerId: string;
  sellerId: string;
  items: Array<{
    productId: string;
    sellerId: string;
    title: string;
    image?: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    variantKey: string;
    selectedOptions: SelectedOption[];
  }>;
  delivery: OrderDocument['delivery'];
  subtotal: number;
  total: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentId: string;
  transactionId: string;
  status: OrderStatus;
  statusHistory: Array<{
    status: OrderStatus;
    at: string;
    note?: string;
  }>;
  tracking: Array<{
    key: string;
    label: string;
    completed: boolean;
    at?: string;
  }>;
  receiptAvailable: boolean;
  canBuyerCancel: boolean;
  createdAt: string;
  updatedAt: string;
}

function buildTracking(order: OrderDocument) {
  const historyMap = new Map(order.statusHistory.map((h) => [h.status, h.at.toISOString()]));
  const sequence: Array<{ key: OrderStatus | 'paid'; label: string }> = [
    { key: 'pending', label: 'Order placed' },
    { key: 'paid', label: 'Payment confirmed' },
    { key: 'processing', label: 'Processing' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'delivered', label: 'Delivered' },
  ];

  const cancelled = order.status === 'cancelled';
  const rank: Record<string, number> = {
    pending: 0,
    confirmed: 1,
    processing: 2,
    shipped: 3,
    delivered: 4,
    cancelled: -1,
  };
  const currentRank = rank[order.status] ?? 0;

  return sequence.map((step) => {
    if (step.key === 'paid') {
      const completed = order.paymentStatus === 'succeeded';
      return {
        key: step.key,
        label: step.label,
        completed,
        at: completed
          ? historyMap.get('confirmed') ?? order.createdAt.toISOString()
          : undefined,
      };
    }
    const stepRank = rank[step.key] ?? 0;
    const completed = !cancelled && currentRank >= stepRank;
    return {
      key: step.key,
      label: step.label,
      completed,
      at: historyMap.get(step.key as OrderStatus),
    };
  });
}

function mapOrder(order: OrderDocument): OrderDto {
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    buyerId: order.buyerId.toString(),
    sellerId: order.sellerId.toString(),
    items: order.items.map((item) => ({
      productId: item.productId.toString(),
      sellerId: item.sellerId.toString(),
      title: item.title,
      image: item.image,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      variantKey: item.variantKey ?? '',
      selectedOptions: item.selectedOptions ?? [],
    })),
    delivery: order.delivery,
    subtotal: order.subtotal,
    total: order.total,
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentId: order.paymentId.toString(),
    transactionId: order.transactionId,
    status: order.status,
    statusHistory: order.statusHistory.map((h) => ({
      status: h.status,
      at: h.at.toISOString(),
      note: h.note,
    })),
    tracking: buildTracking(order),
    receiptAvailable: order.paymentStatus === 'succeeded',
    canBuyerCancel: canBuyerCancel(order.status),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

export class OrderService {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly paymentRepository: PaymentRepository,
  ) {}

  async getForBuyer(buyerId: string, orderId: string): Promise<OrderDto> {
    const order = await this.requireAccessible(orderId, { buyerId });
    return mapOrder(order);
  }

  async getForSeller(sellerId: string, orderId: string): Promise<OrderDto> {
    const order = await this.requireAccessible(orderId, { sellerId });
    return mapOrder(order);
  }

  async listBuyerOrders(
    buyerId: string,
    page: number,
    limit: number,
    status?: OrderStatus | 'active' | 'delivered_history',
  ) {
    const { items, total } = await this.orderRepository.findByBuyer(
      buyerId,
      page,
      limit,
      status,
    );
    return {
      items: items.map(mapOrder),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  async cancelByBuyer(buyerId: string, orderId: string): Promise<OrderDto> {
    const existing = await this.requireAccessible(orderId, { buyerId });
    if (existing.status === 'delivered') {
      throw new AppError(
        'Delivered orders cannot be cancelled.',
        409,
        'ORDER_ALREADY_DELIVERED',
      );
    }
    if (existing.status === 'cancelled') {
      return mapOrder(existing);
    }
    if (!canBuyerCancel(existing.status)) {
      throw new AppError('This order cannot be cancelled.', 409, 'ORDER_NOT_CANCELLABLE');
    }

    const cancelled = await this.orderRepository.cancelIfBuyerCancellable(orderId, buyerId, {
      status: 'cancelled',
      at: new Date(),
      byUserId: new Types.ObjectId(buyerId),
      note: 'Cancelled by buyer',
    });

    if (!cancelled) {
      const refreshed = await this.requireAccessible(orderId, { buyerId });
      if (refreshed.status === 'delivered') {
        throw new AppError(
          'Delivered orders cannot be cancelled.',
          409,
          'ORDER_ALREADY_DELIVERED',
        );
      }
      if (refreshed.status === 'cancelled') {
        return mapOrder(refreshed);
      }
      throw new AppError('This order cannot be cancelled.', 409, 'ORDER_NOT_CANCELLABLE');
    }

    for (const item of cancelled.items) {
      await restoreProductInventory(item.productId, item.quantity, inventoryKeyForLine(item));
      enqueueWatchProductEval(String(item.productId));
    }

    return mapOrder(cancelled);
  }

  async listSellerOrders(sellerId: string, page: number, limit: number) {
    const { items, total } = await this.orderRepository.findBySeller(sellerId, page, limit);
    return {
      items: items.map(mapOrder),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  async updateSellerStatus(
    sellerId: string,
    orderId: string,
    nextStatus: OrderStatus,
  ): Promise<OrderDto> {
    const order = await this.requireAccessible(orderId, { sellerId });
    if (order.status === 'cancelled' || order.status === 'delivered') {
      throw new AppError('This order can no longer be updated.', 409, 'ORDER_LOCKED');
    }

    const allowed = SELLER_TRANSITIONS[order.status] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new AppError(
        `Cannot change order from ${order.status} to ${nextStatus}.`,
        400,
        'INVALID_STATUS_TRANSITION',
      );
    }

    const fromStatus = order.status;
    const updated = await this.orderRepository.transitionSellerStatusIfCurrent(
      orderId,
      sellerId,
      fromStatus,
      nextStatus,
      {
        status: nextStatus,
        at: new Date(),
        byUserId: new Types.ObjectId(sellerId),
      },
    );

    if (!updated) {
      const refreshed = await this.requireAccessible(orderId, { sellerId });
      if (refreshed.status === 'cancelled' || refreshed.status === 'delivered') {
        throw new AppError('This order can no longer be updated.', 409, 'ORDER_LOCKED');
      }
      throw new AppError(
        `Cannot change order from ${refreshed.status} to ${nextStatus}.`,
        409,
        'ORDER_STATUS_CONFLICT',
      );
    }

    if (nextStatus === 'cancelled') {
      for (const item of updated.items) {
        await restoreProductInventory(item.productId, item.quantity, inventoryKeyForLine(item));
        enqueueWatchProductEval(String(item.productId));
      }
    }

    return mapOrder(updated);
  }

  async getReceiptForBuyer(buyerId: string, orderId: string) {
    const order = await this.requireAccessible(orderId, { buyerId });
    const payment = await this.paymentRepository.findById(String(order.paymentId));
    if (!payment?.receipt || payment.status !== 'succeeded') {
      throw new AppError('Receipt is not available yet.', 409, 'RECEIPT_UNAVAILABLE');
    }
    const seller = await UserModel.findById(order.sellerId)
      .select('fullName')
      .lean()
      .exec();
    return {
      ...payment.receipt,
      orderNumber: order.orderNumber,
      transactionId: order.transactionId,
      orderStatus: order.status,
      delivery: order.delivery,
      sellerName: seller?.fullName ?? payment.receipt.businessName,
      buyerName: order.delivery.fullName,
      buyerPhone: order.delivery.phone,
      paymentMethod: order.paymentMethod,
      cardBrand: payment.cardBrand,
      cardLast4: payment.cardLast4,
      mobileWallet: payment.mobileWallet,
      items: order.items.map((item) => ({
        title: item.title,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
        image: item.image,
        variantKey: item.variantKey ?? '',
        selectedOptions: item.selectedOptions ?? [],
      })),
      issuedAt: payment.receipt.issuedAt,
      currency: order.currency,
    };
  }

  private async requireAccessible(
    orderId: string,
    access: { buyerId?: string; sellerId?: string },
  ): Promise<OrderDocument> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }
    if (access.buyerId && String(order.buyerId) !== access.buyerId) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }
    if (access.sellerId && String(order.sellerId) !== access.sellerId) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }
    return order;
  }
}

export { mapOrder };
