import { Schema, model, type HydratedDocument, type InferSchemaType, Types } from 'mongoose';

const notificationReceiptSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    alertId: { type: Schema.Types.ObjectId, ref: 'BuyerAlert', required: false },
    watchId: { type: Schema.Types.ObjectId, ref: 'ListingWatch', required: false },
    source: { type: String, enum: ['alert', 'watch'], default: 'alert', index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 200 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 500 },
    score: { type: Number, min: 0, max: 1 },
    status: { type: String, enum: ['queued', 'sent', 'failed'], default: 'queued', index: true },
    deliveredTokenFingerprints: [{ type: String, trim: true, maxlength: 64 }],
    sentAt: { type: Date },
    readAt: { type: Date },
  },
  { timestamps: true },
);

notificationReceiptSchema.index({ dedupeKey: 1 }, { unique: true });
notificationReceiptSchema.index({ userId: 1, createdAt: -1 });
notificationReceiptSchema.index({ userId: 1, createdAt: -1, _id: -1 });
notificationReceiptSchema.index({ userId: 1, readAt: 1, createdAt: -1 });

export type NotificationReceiptDocument = HydratedDocument<
  InferSchemaType<typeof notificationReceiptSchema>
> & {
  userId: Types.ObjectId;
  alertId?: Types.ObjectId;
  watchId?: Types.ObjectId;
  productId: Types.ObjectId;
};

export const NotificationReceiptModel = model('NotificationReceipt', notificationReceiptSchema);
