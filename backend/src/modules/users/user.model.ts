import mongoose, { Schema } from 'mongoose';
import {
  isDisposableEmailDomain,
  isValidEmailAddress,
  isValidMyanmarPhone,
  normalizeEmail,
  normalizeMyanmarPhone,
} from '../../common/validation/account-validation';
import type { UserRole } from '../auth/auth.types';

export type UserAccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'DELETED';
export type NrcVerificationStatus = 'not_submitted' | 'pending' | 'verified' | 'rejected';
export type SellerVerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface UserDocument extends mongoose.Document {
  fullName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  status?: UserAccountStatus;
  verifiedEmail: boolean;
  profileImageUrl?: string;
  acceptedTermsAt?: Date;
  acceptedPrivacyPolicyAt?: Date;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  lastLoginAt?: Date;
  lastActiveAt?: Date;
  nrcVerification: {
    status: NrcVerificationStatus;
    rawText?: string;
    nrcNumber?: string;
    extractedName?: string;
    /** OCR NRC ID in the script found on the card (often Myanmar). */
    extractedNrcId?: string;
    confidence?: number;
    rejectionReason?: string;
    verifiedAt?: Date;
    /** Private path; never served as a public static URL. */
    nrcImagePath?: string;
  };
  sellerVerification: {
    status: SellerVerificationStatus;
    requestedAt?: Date;
    reviewedAt?: Date;
    reviewNote?: string;
    /** Identity face captured during Become a Seller. Same User lifecycle. */
    faceImagePath?: string;
    location?: {
      type: 'Point';
      coordinates: [number, number];
    };
  };
  /** personal = individual seller; business = store/company after market onboarding */
  sellerType?: 'personal' | 'business';
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    fullName: { type: String, trim: true, required: true, minlength: 2, maxlength: 120 },
    email: {
      type: String,
      trim: true,
      required: true,
      unique: true,
      index: true,
      set: normalizeEmail,
      validate: [
        {
          validator: isValidEmailAddress,
          message: 'Enter a valid email address.',
        },
        {
          validator: (value: string) => !isDisposableEmailDomain(value),
          message: 'Disposable email addresses are not allowed.',
        },
      ],
    },
    phone: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
      set: normalizeMyanmarPhone,
      validate: {
        validator: (value: string | undefined) => value == null || isValidMyanmarPhone(value),
        message: 'Enter a valid Myanmar phone number.',
      },
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['buyer', 'seller', 'admin'], default: 'buyer', index: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'DELETED'],
      default: 'ACTIVE',
      index: true,
    },
    verifiedEmail: { type: Boolean, required: true, default: true },
    profileImageUrl: { type: String, trim: true },
    acceptedTermsAt: { type: Date },
    acceptedPrivacyPolicyAt: { type: Date },
    failedLoginAttempts: { type: Number, required: true, default: 0, min: 0 },
    lockedUntil: { type: Date },
    lastLoginAt: { type: Date },
    lastActiveAt: { type: Date, index: true },
    nrcVerification: {
      status: {
        type: String,
        enum: ['not_submitted', 'pending', 'verified', 'rejected'],
        default: 'not_submitted',
      },
      rawText: { type: String },
      nrcNumber: { type: String, trim: true },
      extractedName: { type: String, trim: true },
      extractedNrcId: { type: String, trim: true },
      confidence: { type: Number, min: 0, max: 1 },
      rejectionReason: { type: String },
      verifiedAt: { type: Date },
      nrcImagePath: { type: String, trim: true },
    },
    sellerVerification: {
      status: {
        type: String,
        enum: ['unverified', 'pending', 'verified', 'rejected'],
        default: 'unverified',
      },
      requestedAt: { type: Date },
      reviewedAt: { type: Date },
      reviewNote: { type: String },
      faceImagePath: { type: String, trim: true },
      location: {
        type: {
          type: String,
          enum: ['Point'],
        },
        coordinates: { type: [Number], default: undefined },
      },
    },
    sellerType: {
      type: String,
      enum: ['personal', 'business'],
      default: 'personal',
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

userSchema.index({ role: 1, 'sellerVerification.status': 1 });
userSchema.index({ 'nrcVerification.status': 1 });

export const UserModel = mongoose.model<UserDocument>('User', userSchema);
