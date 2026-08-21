import { z } from 'zod';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid id format.');

const longitudeSchema = z
  .number({ error: 'Longitude must be a number.' })
  .min(-180, 'Longitude must be between -180 and 180.')
  .max(180, 'Longitude must be between -180 and 180.');

const latitudeSchema = z
  .number({ error: 'Latitude must be a number.' })
  .min(-90, 'Latitude must be between -90 and 90.')
  .max(90, 'Latitude must be between -90 and 90.');

export const listAlertsSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({}),
});

export const getAlertSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectIdSchema }),
  query: z.object({}),
});

export const createAlertSchema = z.object({
  body: z
    .object({
      name: z.string({ error: 'Name is required.' }).trim().min(2).max(120),
      query: z.string({ error: 'Search query is required.' }).trim().min(2).max(500),
      category: z.string().trim().min(1).max(100).optional(),
      minPrice: z.number().min(0).optional(),
      maxPrice: z.number().min(0).optional(),
      location: z
        .object({
          longitude: longitudeSchema,
          latitude: latitudeSchema,
        })
        .optional(),
      maxDistanceMeters: z.number().int().min(100).max(200_000).optional(),
      isActive: z.boolean().optional(),
      notifyEnabled: z.boolean().optional(),
    })
    .refine(
      (v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice,
      { message: 'minPrice cannot be greater than maxPrice.', path: ['minPrice'] },
    ),
  params: z.object({}),
  query: z.object({}),
});

export const updateAlertSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      query: z.string().trim().min(2).max(500).optional(),
      category: z.string().trim().max(100).nullable().optional(),
      minPrice: z.number().min(0).nullable().optional(),
      maxPrice: z.number().min(0).nullable().optional(),
      location: z
        .object({
          longitude: longitudeSchema,
          latitude: latitudeSchema,
        })
        .nullable()
        .optional(),
      maxDistanceMeters: z.number().int().min(100).max(200_000).optional(),
      isActive: z.boolean().optional(),
      notifyEnabled: z.boolean().optional(),
    })
    .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required.' })
    .refine(
      (v) =>
        v.minPrice == null ||
        v.maxPrice == null ||
        Number(v.minPrice) <= Number(v.maxPrice),
      { message: 'minPrice cannot be greater than maxPrice.', path: ['minPrice'] },
    ),
  params: z.object({ id: objectIdSchema }),
  query: z.object({}),
});
