import { Schema, model, type HydratedDocument, type InferSchemaType, Types } from 'mongoose';

const alertLocationSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true }, // [longitude, latitude]
  },
  { _id: false },
);

const buyerAlertSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    query: { type: String, required: true, trim: true, maxlength: 500 },
    queryNormalized: { type: String, required: true, trim: true, maxlength: 500, index: true },
    category: { type: String, trim: true, lowercase: true, maxlength: 100, index: true },
    minPrice: { type: Number, min: 0 },
    maxPrice: { type: Number, min: 0 },
    location: { type: alertLocationSchema },
    maxDistanceMeters: { type: Number, min: 100, max: 200_000, default: 25_000 },
    isActive: { type: Boolean, default: true, index: true },
    notifyEnabled: { type: Boolean, default: true },
    lastMatchedAt: { type: Date },
    matchCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

buyerAlertSchema.index({ userId: 1, queryNormalized: 1, category: 1 }, { unique: true });
buyerAlertSchema.index({ isActive: 1, notifyEnabled: 1, category: 1 });
buyerAlertSchema.index({ location: '2dsphere' }, { sparse: true });
buyerAlertSchema.index({ userId: 1, createdAt: -1 });

export type BuyerAlertDocument = HydratedDocument<InferSchemaType<typeof buyerAlertSchema>> & {
  userId: Types.ObjectId;
};

export const BuyerAlertModel = model('BuyerAlert', buyerAlertSchema);
