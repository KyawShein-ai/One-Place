import mongoose, { Schema } from 'mongoose';

export type FlashDropPackageStatus = 'active' | 'inactive';

export interface FlashDropPackageDocument extends mongoose.Document {
  code: string;
  name: string;
  durationHours: number;
  price: number;
  currency: string;
  notificationPriority: number;
  promotionPriority: number;
  status: FlashDropPackageStatus;
  description?: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const flashDropPackageSchema = new Schema<FlashDropPackageDocument>(
  {
    code: { type: String, required: true, unique: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    durationHours: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'MMK' },
    notificationPriority: { type: Number, default: 1, min: 1, max: 10 },
    promotionPriority: { type: Number, default: 1, min: 1, max: 10 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    description: { type: String, maxlength: 500 },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

export const FlashDropPackageModel = mongoose.model<FlashDropPackageDocument>(
  'FlashDropPackage',
  flashDropPackageSchema,
);
