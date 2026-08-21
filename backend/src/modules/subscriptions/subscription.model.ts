import mongoose, { Schema, Types } from 'mongoose';

export type SubscriptionStatus =
  | 'draft'
  | 'pending'
  | 'active'
  | 'expired'
  | 'cancelled';

export interface SubscriptionDocument extends mongoose.Document {
  userId: Types.ObjectId;
  planId: Types.ObjectId;
  planCode: string;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  amount: number;
  currency: string;
  status: SubscriptionStatus;
  paymentId?: Types.ObjectId;
  transactionId?: string;
  paymentMethod?: 'card' | 'mobile';
  startsAt?: Date;
  endsAt?: Date;
  cancelledAt?: Date;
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

const subscriptionSchema = new Schema<SubscriptionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    planId: { type: Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true, index: true },
    planCode: { type: String, required: true },
    planName: { type: String, required: true },
    billingCycle: { type: String, enum: ['monthly', 'yearly'], required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'MMK' },
    status: {
      type: String,
      enum: ['draft', 'pending', 'active', 'expired', 'cancelled'],
      default: 'draft',
      index: true,
    },
    paymentId: { type: Schema.Types.ObjectId, ref: 'PlatformPayment', index: true },
    transactionId: { type: String, index: true },
    paymentMethod: { type: String, enum: ['card', 'mobile'] },
    startsAt: { type: Date },
    endsAt: { type: Date, index: true },
    cancelledAt: { type: Date },
    receipt: { type: Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false },
);

subscriptionSchema.index({ userId: 1, status: 1, createdAt: -1 });
subscriptionSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'active'] } },
    name: 'subscription_one_open_or_active_per_user',
  },
);

export const SubscriptionModel = mongoose.model<SubscriptionDocument>(
  'Subscription',
  subscriptionSchema,
);
