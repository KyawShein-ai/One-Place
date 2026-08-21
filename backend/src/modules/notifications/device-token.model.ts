import { Schema, model, type HydratedDocument, type InferSchemaType, Types } from 'mongoose';

const deviceTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    token: { type: String, required: true, trim: true, maxlength: 512 },
    platform: { type: String, enum: ['android', 'ios', 'web', 'unknown'], default: 'unknown' },
    deviceId: { type: String, trim: true, maxlength: 200 },
    appVersion: { type: String, trim: true, maxlength: 40 },
    lastSeenAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

deviceTokenSchema.index({ token: 1 }, { unique: true });
deviceTokenSchema.index({ userId: 1, isActive: 1 });
deviceTokenSchema.index({ userId: 1, deviceId: 1 });

export type DeviceTokenDocument = HydratedDocument<InferSchemaType<typeof deviceTokenSchema>> & {
  userId: Types.ObjectId;
};

export const DeviceTokenModel = model('DeviceToken', deviceTokenSchema);
