import mongoose, { Schema, Types } from 'mongoose';

export type BusinessVerificationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected';

export type SellerType = 'personal' | 'business';

export interface BusinessProfileDocument extends mongoose.Document {
  userId: Types.ObjectId;
  storeName: string;
  storeAddress: string;
  city?: string;
  township?: string;
  location?: { type: 'Point'; coordinates: [number, number] };
  storePhotoPath?: string;
  businessLicensePath?: string;
  nrcImagePath?: string;
  phone?: string;
  verificationStatus: BusinessVerificationStatus;
  submittedAt?: Date;
  reviewedAt?: Date;
  reviewedBy?: Types.ObjectId;
  reviewNote?: string;
  rejectionReason?: string;
  verifiedBadgeActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const businessProfileSchema = new Schema<BusinessProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    storeName: { type: String, required: true, trim: true, maxlength: 160 },
    storeAddress: { type: String, required: true, trim: true, maxlength: 400 },
    city: { type: String, trim: true, maxlength: 120 },
    township: { type: String, trim: true, maxlength: 120 },
    location: {
      type: {
        type: String,
        enum: ['Point'],
      },
      // Prevent Mongoose array default [] which breaks 2dsphere indexes.
      coordinates: { type: [Number], default: undefined },
    },
    storePhotoPath: { type: String, trim: true },
    businessLicensePath: { type: String, trim: true },
    nrcImagePath: { type: String, trim: true },
    phone: { type: String, trim: true },
    verificationStatus: {
      type: String,
      enum: ['draft', 'submitted', 'under_review', 'approved', 'rejected'],
      default: 'draft',
      index: true,
    },
    submittedAt: { type: Date },
    reviewedAt: { type: Date },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewNote: { type: String, maxlength: 500 },
    rejectionReason: { type: String, maxlength: 500 },
    verifiedBadgeActive: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, versionKey: false },
);

businessProfileSchema.index({ location: '2dsphere' }, { sparse: true });
businessProfileSchema.index({ verificationStatus: 1, updatedAt: -1 });

export const BusinessProfileModel = mongoose.model<BusinessProfileDocument>(
  'BusinessProfile',
  businessProfileSchema,
);
