import mongoose, { Schema, Types } from 'mongoose';

export interface ListingWatchDocument extends mongoose.Document {
  userId: Types.ObjectId;
  productId: Types.ObjectId;
  lastEffectivePrice: number;
  lastPurchasable: boolean;
  restockGeneration: number;
  createdAt: Date;
  updatedAt: Date;
}

const listingWatchSchema = new Schema<ListingWatchDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    lastEffectivePrice: { type: Number, required: true, min: 0 },
    lastPurchasable: { type: Boolean, required: true },
    restockGeneration: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

listingWatchSchema.index({ userId: 1, productId: 1 }, { unique: true });
listingWatchSchema.index({ productId: 1, userId: 1 });
listingWatchSchema.index({ userId: 1, createdAt: -1 });

export const ListingWatchModel = mongoose.model<ListingWatchDocument>(
  'ListingWatch',
  listingWatchSchema,
);
