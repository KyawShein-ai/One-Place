import { z } from 'zod';
import { isAllowedProductImageUrl } from '../../common/utils/public-upload-path';
import { MAX_OPTION_GROUPS, MAX_VALUES_PER_GROUP, OPTION_NAME_MAX, OPTION_VALUE_MAX } from './product-options';
import { MAX_VARIANTS } from './product-variants';

const optionGroupSchema = z.object({
  name: z.string().min(1).max(OPTION_NAME_MAX + 20),
  values: z.array(z.string().min(1).max(OPTION_VALUE_MAX + 20)).min(1).max(MAX_VALUES_PER_GROUP),
});

const sellerVariantSchema = z.object({
  selectedOptions: z
    .array(
      z.object({
        name: z.string().min(1).max(OPTION_NAME_MAX + 20),
        value: z.string().min(1).max(OPTION_VALUE_MAX + 20),
      }),
    )
    .min(1)
    .max(MAX_OPTION_GROUPS),
  quantity: z.number({ error: 'Variant quantity must be a number.' }).int().min(0).max(9999),
});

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

const publicProductStatusSchema = z.enum(['active', 'sold', 'paused'], {
  error: 'Status must be active, sold, or paused.',
});
const productConditionSchema = z.enum(['new', 'like_new', 'used'], {
  error: 'Condition must be new, like_new, or used.',
});

export const listProductsSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.preprocess((v) => Number(v), z.number().int().positive().default(1)).optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(100).default(20)).optional(),
    search: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    condition: productConditionSchema.optional(),
    minPrice: z.preprocess((v) => (v === undefined ? undefined : Number(v)), z.number().min(0)).optional(),
    maxPrice: z.preprocess((v) => (v === undefined ? undefined : Number(v)), z.number().min(0)).optional(),
    city: z.string().trim().max(100).optional(),
    status: publicProductStatusSchema.optional(),
    sellerId: objectIdSchema.optional(),
    sortBy: z.enum(['createdAt', 'price', 'title', 'popularity']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
});

export const getProductSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectIdSchema }),
  query: z.object({}),
});

export const createProductSchema = z.object({
  body: z.object({
    title: z
      .string({ error: 'Title is required.' })
      .trim()
      .min(3, 'Title must be at least 3 characters.')
      .max(200, 'Title must be at most 200 characters.'),
    description: z
      .string({ error: 'Description is required.' })
      .trim()
      .min(10, 'Description must be at least 10 characters.')
      .max(3000, 'Description must be at most 3000 characters.'),
    price: z
      .number({ error: 'Price must be a number.' })
      .min(0, 'Price cannot be negative.'),
    quantity: z
      .number({ error: 'Quantity must be a number.' })
      .int()
      .min(0, 'Quantity cannot be negative.')
      .max(9999, 'Quantity is too large.')
      .optional(),
    category: z
      .string({ error: 'Category is required.' })
      .trim()
      .min(1, 'Please select a category.')
      .max(100, 'Category is too long.'),
    condition: productConditionSchema,
    images: z
      .array(
        z
          .string()
          .trim()
          .min(1, 'Image URL cannot be empty.')
          .max(500, 'Image URL is too long.')
          .refine(
            (value) => isAllowedProductImageUrl(value),
            'Image must be a public uploaded path or https URL (private documents are not allowed).',
          ),
      )
      .max(10, 'You can upload at most 10 images.')
      .optional(),
    location: z
      .object({
        longitude: longitudeSchema,
        latitude: latitudeSchema,
      })
      .optional(),
    address: z.string().trim().max(300, 'Address must be at most 300 characters.').optional(),
    city: z.string().trim().max(100, 'City must be at most 100 characters.').optional(),
    tags: z
      .array(z.string().trim().min(1).max(40, 'Each tag must be at most 40 characters.'))
      .max(20, 'You can add at most 20 tags.')
      .optional(),
    optionGroups: z.array(optionGroupSchema).max(MAX_OPTION_GROUPS).optional(),
    variants: z.array(sellerVariantSchema).max(MAX_VARIANTS).optional(),
  }).superRefine((body, ctx) => {
    const hasOptions = Array.isArray(body.optionGroups) && body.optionGroups.length > 0;
    if (hasOptions) {
      if (!body.variants || body.variants.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['variants'],
          message: 'Set remaining stock for every option combination.',
        });
      }
      return;
    }
    if (body.quantity === undefined || body.quantity < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quantity'],
        message: 'Quantity must be at least 1.',
      });
    }
  }),
  params: z.object({}),
  query: z.object({}),
});

export const updateProductSchema = z.object({
  body: z
    .object({
      title: z
        .string()
        .trim()
        .min(3, 'Title must be at least 3 characters.')
        .max(200, 'Title must be at most 200 characters.')
        .optional(),
      description: z
        .string()
        .trim()
        .min(10, 'Description must be at least 10 characters.')
        .max(3000, 'Description must be at most 3000 characters.')
        .optional(),
      price: z.number({ error: 'Price must be a number.' }).min(0, 'Price cannot be negative.').optional(),
      quantity: z
        .number({ error: 'Quantity must be a number.' })
        .int()
        .min(0, 'Quantity cannot be negative.')
        .max(9999, 'Quantity is too large.')
        .optional(),
      category: z
        .string()
        .trim()
        .min(1, 'Please select a category.')
        .max(100, 'Category is too long.')
        .optional(),
      condition: productConditionSchema.optional(),
      images: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(500)
            .refine(
              (value) => isAllowedProductImageUrl(value),
              'Image must be a public uploaded path or https URL (private documents are not allowed).',
            ),
        )
        .max(10, 'You can upload at most 10 images.')
        .optional(),
      location: z
        .object({ longitude: longitudeSchema, latitude: latitudeSchema })
        .nullable()
        .optional(),
      address: z.string().trim().max(300, 'Address must be at most 300 characters.').optional(),
      city: z.string().trim().max(100, 'City must be at most 100 characters.').optional(),
      status: publicProductStatusSchema.optional(),
      tags: z
        .array(z.string().trim().min(1).max(40))
        .max(20, 'You can add at most 20 tags.')
        .optional(),
      optionGroups: z.array(optionGroupSchema).max(MAX_OPTION_GROUPS).optional(),
      variants: z.array(sellerVariantSchema).max(MAX_VARIANTS).optional(),
    })
    .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required.' }),
  params: z.object({ id: objectIdSchema }),
  query: z.object({}),
});

export const nearbySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    longitude: z.preprocess((v) => Number(v), longitudeSchema),
    latitude: z.preprocess((v) => Number(v), latitudeSchema),
    maxDistance: z
      .preprocess((v) => (v === undefined ? undefined : Number(v)), z.number().int().positive().max(100_000))
      .optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(100).default(20)).optional(),
  }),
});

export const myProductsSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.preprocess((v) => Number(v), z.number().int().positive().default(1)).optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(100).default(20)).optional(),
    status: publicProductStatusSchema.optional(),
  }),
});
