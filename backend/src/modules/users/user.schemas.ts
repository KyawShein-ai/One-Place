import { z } from 'zod';
import { isValidMyanmarPhone, normalizeMyanmarPhone } from '../../common/validation/account-validation';

export const updateProfileSchema = z.object({
  body: z
    .object({
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: z
        .string()
        .trim()
        .transform(normalizeMyanmarPhone)
        .refine(isValidMyanmarPhone, 'Enter a valid Myanmar phone number.')
        .optional(),
      profileImageUrl: z.string().trim().url().max(2048).optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one profile field is required.',
    }),
  params: z.object({}),
  query: z.object({}),
});
