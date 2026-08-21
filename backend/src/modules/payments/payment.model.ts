import mongoose, { Schema, Types } from 'mongoose';

export type PaymentMethod = 'card' | 'mobile';
export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'expired';

export interface PaymentDocument extends mongoose.Document {
  checkoutSessionId: Types.ObjectId;
  orderId?: Types.ObjectId;
  buyerId: Types.ObjectId;
  method: PaymentMethod;
  provider: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  transactionId: string;
  providerReference: string;
  idempotencyKey: string;
  failureCode?: string;
  failureReason?: string;
  mobileWallet?: string;
  cardBrand?: string;
  cardLast4?: string;
  receipt?: {
    issuedAt: Date;
    businessName: string;
    orderNumber?: string;
    lines: Array<{
      title: string;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      selectedOptions?: Array<{ name: string; value: string }>;
    }>;
    subtotal: number;
    total: number;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
  };
  expiresAt: Date;
  processedAt?: Date;
  processingHeartbeatAt?: Date;
  providerAuthorizedAt?: Date;
  claimedInventory?: Array<{
    productId: Types.ObjectId;
    quantity: number;
    variantKey: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<PaymentDocument>(
  {
    checkoutSessionId: {
      type: Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
      index: true,
    },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    method: { type: String, enum: ['card', 'mobile'], required: true },
    provider: { type: String, required: true, default: 'internal_checkout' },
    status: {
      type: String,
      enum: ['pending', 'processing', 'succeeded', 'failed', 'cancelled', 'expired'],
      default: 'pending',
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'MMK' },
    transactionId: { type: String, required: true, unique: true, index: true },
    providerReference: { type: String, required: true, unique: true, index: true },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    failureCode: { type: String, trim: true },
    failureReason: { type: String, trim: true, maxlength: 300 },
    mobileWallet: { type: String, trim: true },
    cardBrand: { type: String, trim: true },
    cardLast4: { type: String, trim: true, maxlength: 4 },
    receipt: { type: Schema.Types.Mixed },
    expiresAt: { type: Date, required: true, index: true },
    processedAt: { type: Date },
    processingHeartbeatAt: { type: Date },
    providerAuthorizedAt: { type: Date },
    claimedInventory: {
      type: [
        new Schema(
          {
            productId: { type: Schema.Types.ObjectId, required: true },
            quantity: { type: Number, required: true, min: 1 },
            variantKey: { type: String, trim: true, default: '', maxlength: 500 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
  },
  { timestamps: true, versionKey: false },
);

paymentSchema.index({ buyerId: 1, createdAt: -1 });
paymentSchema.index({ checkoutSessionId: 1, status: 1 });
// At most one in-flight payment per checkout (prevents concurrent initialize races).
paymentSchema.index(
  { checkoutSessionId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'processing'] } },
    name: 'payment_one_open_per_checkout',
  },
);

export const PaymentModel = mongoose.model<PaymentDocument>('Payment', paymentSchema);
