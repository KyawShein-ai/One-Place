import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const aiMatchCacheSchema = new Schema(
  {
    cacheKey: { type: String, required: true, trim: true, maxlength: 128 },
    matched: { type: Boolean, required: true },
    score: { type: Number, required: true, min: 0, max: 1 },
    reason: { type: String, trim: true, maxlength: 500 },
    model: { type: String, trim: true, maxlength: 160 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

aiMatchCacheSchema.index({ cacheKey: 1 }, { unique: true });
aiMatchCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AiMatchCacheDocument = HydratedDocument<InferSchemaType<typeof aiMatchCacheSchema>>;

export const AiMatchCacheModel = model('AiMatchCache', aiMatchCacheSchema);
