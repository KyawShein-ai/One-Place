import { Types } from 'mongoose';
import type { CheckoutSessionDocument } from './checkout.model';
import { CheckoutSessionModel } from './checkout.model';

export class CheckoutRepository {
  async create(
    data: Partial<CheckoutSessionDocument> & {
      buyerId: Types.ObjectId;
      sellerId: Types.ObjectId;
      items: CheckoutSessionDocument['items'];
      delivery: CheckoutSessionDocument['delivery'];
      source: CheckoutSessionDocument['source'];
      subtotal: number;
      total: number;
      expiresAt: Date;
    },
  ): Promise<CheckoutSessionDocument> {
    return CheckoutSessionModel.create(data);
  }

  async findById(id: string): Promise<CheckoutSessionDocument | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    return CheckoutSessionModel.findById(id).exec();
  }

  async findByIdempotencyKey(
    buyerId: string,
    idempotencyKey: string,
  ): Promise<CheckoutSessionDocument | null> {
    return CheckoutSessionModel.findOne({
      buyerId: new Types.ObjectId(buyerId),
      idempotencyKey,
    }).exec();
  }

  async save(session: CheckoutSessionDocument): Promise<CheckoutSessionDocument> {
    return session.save();
  }
}
