import mongoose, { Schema } from 'mongoose';

export interface PasswordResetTokenDocument extends mongoose.Document {
  userId: mongoose.Types.ObjectId;
  otpHash?: string;
  resetTokenHash?: string;
  expiresAt: Date;
  resendAvailableAt: Date;
  failedAttempts: number;
}

const passwordResetTokenSchema = new Schema<PasswordResetTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    otpHash: { type: String },
    resetTokenHash: { type: String },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    resendAvailableAt: { type: Date, required: true },
    failedAttempts: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

passwordResetTokenSchema.index({ resetTokenHash: 1 });

export const PasswordResetTokenModel = mongoose.model<PasswordResetTokenDocument>(
  'PasswordResetToken',
  passwordResetTokenSchema,
);
