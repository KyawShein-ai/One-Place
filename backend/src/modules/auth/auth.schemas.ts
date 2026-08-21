import { z } from 'zod';
import {
  getPasswordValidationError,
  isDisposableEmailDomain,
  isValidEmailAddress,
  isValidMyanmarPhone,
  normalizeEmail,
  normalizeMyanmarPhone,
} from '../../common/validation/account-validation';

const nameSchema = z.string().trim().min(2).max(120);
const phoneSchema = z
  .string()
  .trim()
  .transform(normalizeMyanmarPhone)
  .refine(isValidMyanmarPhone, 'Enter a valid Myanmar phone number.');
const emailSchema = z
  .string()
  .trim()
  .transform(normalizeEmail)
  .refine((value) => value.length > 0, 'Email is required.')
  .refine(isValidEmailAddress, 'Enter a valid email address.')
  .refine((value) => !isDisposableEmailDomain(value), 'Disposable email addresses are not allowed.');
const otpSchema = z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits.');
const passwordSchema = z
  .string()
  .min(8)
  .max(72)
  .superRefine((value, context) => {
    const message = getPasswordValidationError(value);
    if (message) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message,
      });
    }
  });
const acceptanceSchema = z.boolean().refine((value) => value, 'You must accept this policy to continue.');
const deviceSchema = z.object({
  deviceId: z.string().trim().min(1).max(200).optional(),
  deviceName: z.string().trim().min(1).max(200).optional(),
  platform: z.string().trim().min(1).max(100).optional(),
});

export const registerSchema = z.object({
  body: z.object({
    fullName: nameSchema,
    phone: phoneSchema,
    email: emailSchema,
    password: passwordSchema,
    acceptedTerms: acceptanceSchema,
    acceptedPrivacyPolicy: acceptanceSchema,
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const verifyRegistrationOtpSchema = z.object({
  body: z.object({
    email: emailSchema,
    otp: otpSchema,
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const resendRegistrationOtpSchema = z.object({
  body: z.object({
    email: emailSchema,
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(8).max(72),
  }).merge(deviceSchema).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const refreshSessionSchema = z.object({
  body: z.object({
    refreshToken: z.string().min(32),
  }).merge(deviceSchema).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const requestPasswordResetOtpSchema = z.object({
  body: z.object({
    email: emailSchema,
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const verifyPasswordResetOtpSchema = z.object({
  body: z.object({
    email: emailSchema,
    otp: otpSchema,
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const resetPasswordSchema = z.object({
  body: z.object({
    email: emailSchema,
    resetToken: z.string().min(32),
    password: passwordSchema,
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});
