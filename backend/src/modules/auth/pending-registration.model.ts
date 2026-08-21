import mongoose, { Schema } from 'mongoose';
import {
  isDisposableEmailDomain,
  isValidEmailAddress,
  isValidMyanmarPhone,
  normalizeEmail,
  normalizeMyanmarPhone,
} from '../../common/validation/account-validation';

export interface PendingRegistrationDocument extends mongoose.Document {
  fullName: string;
  phone: string;
  email: string;
  passwordHash: string;
  otpHash: string;
  acceptedTermsAt: Date;
  acceptedPrivacyPolicyAt: Date;
  expiresAt: Date;
  resendAvailableAt: Date;
  failedAttempts: number;
  createdAt: Date;
  updatedAt: Date;
}

const pendingRegistrationSchema = new Schema<PendingRegistrationDocument>(
  {
    fullName: { type: String, trim: true, required: true, minlength: 2, maxlength: 120 },
    phone: {
      type: String,
      trim: true,
      required: true,
      unique: true,
      index: true,
      set: normalizeMyanmarPhone,
      validate: {
        validator: isValidMyanmarPhone,
        message: 'Enter a valid Myanmar phone number.',
      },
    },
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
    passwordHash: { type: String, required: true },
    otpHash: { type: String, required: true },
    acceptedTermsAt: { type: Date, required: true },
    acceptedPrivacyPolicyAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    resendAvailableAt: { type: Date, required: true },
    failedAttempts: { type: Number, required: true, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export const PendingRegistrationModel = mongoose.model<PendingRegistrationDocument>(
  'PendingRegistration',
  pendingRegistrationSchema,
);
