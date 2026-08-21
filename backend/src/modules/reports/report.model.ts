import mongoose, { Schema, Types } from 'mongoose';

export type ReportTargetType = 'user' | 'product' | 'seller';
export type ReportStatus = 'open' | 'under_review' | 'resolved' | 'dismissed';

export interface ReportDocument extends mongoose.Document {
  reporterId: Types.ObjectId;
  targetType: ReportTargetType;
  targetId: Types.ObjectId;
  reason: string;
  details?: string;
  status: ReportStatus;
  resolutionNote?: string;
  resolvedBy?: Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<ReportDocument>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: ['user', 'product', 'seller'], required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
    // Keep free-text so admin reads of legacy reports are not broken.
    // Buyer POST enforces the v1 reason enum in Zod.
    reason: { type: String, required: true, trim: true, maxlength: 200 },
    details: { type: String, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ['open', 'under_review', 'resolved', 'dismissed'],
      default: 'open',
      index: true,
    },
    resolutionNote: { type: String, maxlength: 1000 },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });

export const ReportModel = mongoose.model<ReportDocument>('Report', reportSchema);
