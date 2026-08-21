import mongoose, { Schema } from 'mongoose';

export type BillingCycle = 'monthly' | 'yearly';
export type PlanStatus = 'active' | 'inactive';

export interface SubscriptionPlanDocument extends mongoose.Document {
  code: string;
  name: string;
  billingCycle: BillingCycle;
  price: number;
  currency: string;
  benefits: string[];
  status: PlanStatus;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionPlanSchema = new Schema<SubscriptionPlanDocument>(
  {
    code: { type: String, required: true, unique: true, trim: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    billingCycle: { type: String, enum: ['monthly', 'yearly'], required: true, index: true },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'MMK', trim: true },
    benefits: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

export const SubscriptionPlanModel = mongoose.model<SubscriptionPlanDocument>(
  'SubscriptionPlan',
  subscriptionPlanSchema,
);
