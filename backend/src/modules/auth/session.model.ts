import mongoose, { Schema } from 'mongoose';

export interface UserSessionDocument extends mongoose.Document {
  userId: mongoose.Types.ObjectId;
  deviceId: string;
  deviceName: string;
  platform: string;
  ipAddress: string;
  refreshTokenHash: string;
  /** Prior refresh hash retained solely to detect reuse after rotation. */
  previousRefreshTokenHash?: string;
  expiresAt: Date;
  createdAt: Date;
  lastActiveAt: Date;
  updatedAt: Date;
}

const userSessionSchema = new Schema<UserSessionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, trim: true, maxlength: 200 },
    deviceName: { type: String, required: true, trim: true, maxlength: 200 },
    platform: { type: String, required: true, trim: true, maxlength: 100 },
    ipAddress: { type: String, required: true, trim: true, maxlength: 120 },
    refreshTokenHash: { type: String, required: true, unique: true, index: true },
    previousRefreshTokenHash: { type: String, index: true, sparse: true },
    expiresAt: { type: Date, required: true },
    lastActiveAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

userSessionSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
userSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const UserSessionModel = mongoose.model<UserSessionDocument>('UserSession', userSessionSchema);
