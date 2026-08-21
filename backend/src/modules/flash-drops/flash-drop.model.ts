import mongoose, { Schema, Types } from 'mongoose';

export type FlashDropStatus =
  | 'draft'
  | 'pending_payment'
  | 'active'
  | 'expired'
  | 'cancelled';

export interface FlashDropDocument extends mongoose.Document {
  sellerId: Types.ObjectId;
  productId: Types.ObjectId;
  packageId: Types.ObjectId;
  packageCode: string;
  packageName: string;
  durationHours: number;
  amount: number;
  currency: string;
  originalPrice?: number;
  discountPercent?: number;
  discountAmount?: number;
  flashPrice?: number;
  status: FlashDropStatus;
  paymentId?: Types.ObjectId;
  transactionId?: string;
  paymentMethod?: 'card' | 'mobile';
  startsAt?: Date;
  endsAt?: Date;
  promotionPriority: number;
  notificationPriority: number;
  receipt?: {
    issuedAt: Date;
    businessName: string;
    lines: Array<{ title: string; quantity: number; unitPrice: number; lineTotal: number }>;
    subtotal: number;
    total: number;
    paymentMethod: string;
    paymentStatus: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const flashDropSchema = new Schema<FlashDropDocument>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    packageId: { type: Schema.Types.ObjectId, ref: 'FlashDropPackage', required: true },
    packageCode: { type: String, required: true },
    packageName: { type: String, required: true },
    durationHours: { type: Number, required: true, min: 1 },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'MMK' },
    originalPrice: { type: Number, min: 0 },
    discountPercent: { type: Number, min: 0, max: 99 },
    discountAmount: { type: Number, min: 0 },
    flashPrice: { type: Number, min: 0 },
    status: {
      type: String,
      enum: ['draft', 'pending_payment', 'active', 'expired', 'cancelled'],
      default: 'draft',
      index: true,
    },
    paymentId: { type: Schema.Types.ObjectId, ref: 'PlatformPayment', index: true },
    transactionId: { type: String, index: true },
    paymentMethod: { type: String, enum: ['card', 'mobile'] },
    startsAt: { type: Date },
    endsAt: { type: Date, index: true },
    promotionPriority: { type: Number, default: 1 },
    notificationPriority: { type: Number, default: 1 },
    receipt: { type: Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false },
);

flashDropSchema.index({ status: 1, endsAt: 1 });
flashDropSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
flashDropSchema.index({ productId: 1, status: 1 });
flashDropSchema.index(
  { productId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending_payment', 'active'] } },
    name: 'flash_drop_one_open_or_active_per_product',
  },
);

export const FlashDropModel = mongoose.model<FlashDropDocument>('FlashDrop', flashDropSchema);
