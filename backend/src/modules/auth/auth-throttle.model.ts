import mongoose, { Schema } from 'mongoose';

export interface AuthThrottleDocument extends mongoose.Document {
  action: string;
  scopeType: 'ip' | 'email' | 'phone';
  scopeValue: string;
  attemptCount: number;
  windowExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const authThrottleSchema = new Schema<AuthThrottleDocument>(
  {
    action: { type: String, required: true, trim: true, maxlength: 120 },
    scopeType: { type: String, required: true, enum: ['ip', 'email', 'phone'] },
    scopeValue: { type: String, required: true, trim: true, maxlength: 320 },
    attemptCount: { type: Number, required: true, min: 0, default: 0 },
    windowExpiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

authThrottleSchema.index({ action: 1, scopeType: 1, scopeValue: 1 }, { unique: true });
authThrottleSchema.index({ windowExpiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthThrottleModel = mongoose.model<AuthThrottleDocument>('AuthThrottle', authThrottleSchema);
