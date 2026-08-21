import mongoose, { Schema, Types } from 'mongoose';
import type { PaymentMethod, PaymentStatus } from '../payments/payment.model';

/**
 * Platform payments for Week 5 monetization (subscriptions, flash drops).
 * Reuses the same PaymentProvider abstraction as Week 4 order checkout.
 * Never stores CVV / full PAN.
 */
export type PlatformPaymentPurpose = 'subscription' | 'flash_drop';

export interface PlatformPaymentDocument extends mongoose.Document {
  purpose: PlatformPaymentPurpose;
  purposeId: Types.ObjectId;
  userId: Types.ObjectId;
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
  expiresAt: Date;
  processedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const platformPaymentSchema = new Schema<PlatformPaymentDocument>(
  {
    purpose: { type: String, enum: ['subscription', 'flash_drop'], required: true, index: true },
    purposeId: { type: Schema.Types.ObjectId, required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    method: { type: String, enum: ['card', 'mobile'], required: true },
    provider: { type: String, required: true, default: 'internal_checkout' },
    status: {
      type: String,
      enum: ['pending', 'processing', 'succeeded', 'failed', 'cancelled', 'expired'],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'MMK' },
    transactionId: { type: String, required: true, unique: true, index: true },
    providerReference: { type: String, required: true, unique: true, index: true },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    failureCode: { type: String },
    failureReason: { type: String },
    mobileWallet: { type: String },
    cardBrand: { type: String },
    cardLast4: { type: String },
    expiresAt: { type: Date, required: true },
    processedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

platformPaymentSchema.index({ purpose: 1, purposeId: 1, status: 1 });
platformPaymentSchema.index(
  { purpose: 1, purposeId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'processing'] } },
    name: 'platform_payment_one_open_per_purpose',
  },
);

export const PlatformPaymentModel = mongoose.model<PlatformPaymentDocument>(
  'PlatformPayment',
  platformPaymentSchema,
);
