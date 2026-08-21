import { Types } from 'mongoose';
import type { OrderDocument } from './order.model';
import { OrderModel } from './order.model';

export class OrderRepository {
  async create(
    data: Partial<OrderDocument> & {
      orderNumber: string;
      buyerId: Types.ObjectId;
      sellerId: Types.ObjectId;
      items: OrderDocument['items'];
      delivery: OrderDocument['delivery'];
      subtotal: number;
      total: number;
      paymentMethod: OrderDocument['paymentMethod'];
      paymentStatus: OrderDocument['paymentStatus'];
      paymentId: Types.ObjectId;
      transactionId: string;
      checkoutSessionId: Types.ObjectId;
      status: OrderDocument['status'];
      statusHistory: OrderDocument['statusHistory'];
    },
  ): Promise<OrderDocument> {
    return OrderModel.create(data);
  }

  async findById(id: string): Promise<OrderDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return OrderModel.findById(id).exec();
  }

  async findByCheckoutSessionId(checkoutSessionId: string): Promise<OrderDocument | null> {
    return OrderModel.findOne({
      checkoutSessionId: new Types.ObjectId(checkoutSessionId),
    }).exec();
  }

  async findByBuyer(
    buyerId: string,
    page: number,
    limit: number,
    status?: OrderDocument['status'] | 'active' | 'delivered_history',
  ): Promise<{ items: OrderDocument[]; total: number }> {
    const filter: Record<string, unknown> = { buyerId: new Types.ObjectId(buyerId) };
    if (status === 'active') {
      filter.status = { $in: ['pending', 'confirmed', 'processing', 'shipped'] };
    } else if (status === 'delivered_history') {
      filter.status = 'delivered';
    } else if (status) {
      filter.status = status;
    }
    const [items, total] = await Promise.all([
      OrderModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      OrderModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }

  /**
   * Atomically cancel an order if still in a buyer-cancellable status.
   * Prevents duplicate cancel races (delivered/cancelled already locked out).
   */
  async cancelIfBuyerCancellable(
    orderId: string,
    buyerId: string,
    historyEntry: OrderDocument['statusHistory'][number],
  ): Promise<OrderDocument | null> {
    if (!Types.ObjectId.isValid(orderId)) return null;
    return OrderModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(orderId),
        buyerId: new Types.ObjectId(buyerId),
        status: { $in: ['pending', 'confirmed', 'processing'] },
      },
      {
        $set: { status: 'cancelled' },
        $push: { statusHistory: historyEntry },
      },
      { new: true },
    ).exec();
  }

  /**
   * Atomically transition seller order status from an expected current status.
   * Prevents lost updates vs concurrent buyer cancel / other seller updates.
   */
  async transitionSellerStatusIfCurrent(
    orderId: string,
    sellerId: string,
    fromStatus: OrderDocument['status'],
    toStatus: OrderDocument['status'],
    historyEntry: OrderDocument['statusHistory'][number],
  ): Promise<OrderDocument | null> {
    if (!Types.ObjectId.isValid(orderId)) return null;
    return OrderModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(orderId),
        sellerId: new Types.ObjectId(sellerId),
        status: fromStatus,
      },
      {
        $set: { status: toStatus },
        $push: { statusHistory: historyEntry },
      },
      { new: true },
    ).exec();
  }

  async findBySeller(
    sellerId: string,
    page: number,
    limit: number,
  ): Promise<{ items: OrderDocument[]; total: number }> {
    const filter = { sellerId: new Types.ObjectId(sellerId) };
    const [items, total] = await Promise.all([
      OrderModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      OrderModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }

  async save(order: OrderDocument): Promise<OrderDocument> {
    return order.save();
  }
}
