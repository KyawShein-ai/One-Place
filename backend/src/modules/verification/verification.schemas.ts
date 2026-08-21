import { z } from 'zod';

export const submitNrcSchema = z.object({
  body: z
    .object({
      nrcImagePath: z
        .string()
        .trim()
        .max(500)
        .refine((value) => value.startsWith('/uploads/private/'), 'Invalid document path.'),
    })
    .strict(),
  params: z.object({}),
  query: z.object({}),
});

export const requestSellerSchema = z.object({
  body: z.object({
    faceImagePath: z
      .string()
      .trim()
      .max(500)
      .refine((value) => value.startsWith('/uploads/private/'), 'Invalid document path.')
      .optional(),
    nrcImagePath: z
      .string()
      .trim()
      .max(500)
      .refine((value) => value.startsWith('/uploads/private/'), 'Invalid document path.')
      .optional(),
    longitude: z.number().min(-180).max(180).optional(),
    latitude: z.number().min(-90).max(90).optional(),
  }).default({}),
  params: z.object({}),
  query: z.object({}),
});

export const reviewNrcSchema = z.object({
  body: z.object({
    userId: z.string().regex(/^[a-fA-F0-9]{24}$/),
    approved: z.boolean(),
    note: z.string().trim().max(250).optional(),
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});

export const reviewSellerSchema = z.object({
  body: z.object({
    userId: z.string().regex(/^[a-fA-F0-9]{24}$/),
    approved: z.boolean(),
    note: z.string().trim().max(250).optional(),
  }).strict(),
  params: z.object({}),
  query: z.object({}),
});
