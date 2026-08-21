import mongoose, { Schema, Types } from 'mongoose';

export type RevenueSource = 'subscription' | 'flash_drop';
export type RevenueStatus = 'recognized' | 'void';

export interface RevenueTransactionDocument extends mongoose.Document {
  source: RevenueSource;
  sourceId: Types.ObjectId;
  paymentId: Types.ObjectId;
  userId: Types.ObjectId;
  amount: number;
  currency: string;
  transactionId: string;
  status: RevenueStatus;
  recognizedAt: Date;
  meta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const revenueTransactionSchema = new Schema<RevenueTransactionDocument>(
  {
    source: { type: String, enum: ['subscription', 'flash_drop'], required: true, index: true },
    sourceId: { type: Schema.Types.ObjectId, required: true, index: true },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'PlatformPayment',
      required: true,
      unique: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'MMK' },
    transactionId: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['recognized', 'void'], default: 'recognized', index: true },
    recognizedAt: { type: Date, required: true, index: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false },
);

revenueTransactionSchema.index({ source: 1, recognizedAt: -1 });
revenueTransactionSchema.index({ status: 1, recognizedAt: -1 });

export const RevenueTransactionModel = mongoose.model<RevenueTransactionDocument>(
  'RevenueTransaction',
  revenueTransactionSchema,
);
