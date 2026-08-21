import mongoose, { Schema } from 'mongoose';

export type AuditAction =
  | 'REGISTRATION'
  | 'LOGIN'
  | 'LOGOUT'
  | 'REFRESH_TOKEN'
  | 'PASSWORD_RESET'
  | 'SELLER_VERIFICATION'
  | 'OTP_REQUEST'
  | 'OTP_VERIFICATION';

export type AuditStatus = 'success' | 'failure';

export interface AuditLogDocument extends mongoose.Document {
  timestamp: Date;
  userId?: mongoose.Types.ObjectId;
  device: string;
  ipAddress: string;
  action: AuditAction;
  status: AuditStatus;
}

const auditLogSchema = new Schema<AuditLogDocument>(
  {
    timestamp: { type: Date, required: true, default: () => new Date(), index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    device: { type: String, required: true, trim: true, maxlength: 300 },
    ipAddress: { type: String, required: true, trim: true, maxlength: 120 },
    action: {
      type: String,
      required: true,
      enum: ['REGISTRATION', 'LOGIN', 'LOGOUT', 'REFRESH_TOKEN', 'PASSWORD_RESET', 'SELLER_VERIFICATION', 'OTP_REQUEST', 'OTP_VERIFICATION'],
      index: true,
    },
    status: { type: String, required: true, enum: ['success', 'failure'], index: true },
  },
  {
    versionKey: false,
  },
);

auditLogSchema.index({ userId: 1, timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });

export const AuditLogModel = mongoose.model<AuditLogDocument>('AuditLog', auditLogSchema);
