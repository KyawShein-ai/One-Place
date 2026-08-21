import { Types } from 'mongoose';
import type { PaymentDocument } from './payment.model';
import { PaymentModel } from './payment.model';

export class PaymentRepository {
  async create(
    data: Partial<PaymentDocument> & {
      checkoutSessionId: Types.ObjectId;
      buyerId: Types.ObjectId;
      method: PaymentDocument['method'];
      amount: number;
      transactionId: string;
      providerReference: string;
      idempotencyKey: string;
      expiresAt: Date;
    },
  ): Promise<PaymentDocument> {
    return PaymentModel.create(data);
  }

  async findById(id: string): Promise<PaymentDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return PaymentModel.findById(id).exec();
  }

  async findByIdempotencyKey(key: string): Promise<PaymentDocument | null> {
    return PaymentModel.findOne({ idempotencyKey: key }).exec();
  }

  async findByTransactionId(transactionId: string): Promise<PaymentDocument | null> {
    return PaymentModel.findOne({ transactionId }).exec();
  }

  async findLatestByCheckout(checkoutSessionId: string): Promise<PaymentDocument | null> {
    return PaymentModel.findOne({ checkoutSessionId: new Types.ObjectId(checkoutSessionId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  async save(payment: PaymentDocument): Promise<PaymentDocument> {
    return payment.save();
  }
}
