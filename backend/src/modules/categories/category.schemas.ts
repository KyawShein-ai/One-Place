import { z } from 'zod';

const slugField = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens.');

export const createCategorySchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(80),
    slug: slugField,
    description: z.string().trim().max(300).optional(),
    icon: z.string().trim().max(10).optional(),
    sortOrder: z.number().int().min(0).optional(),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const updateCategorySchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      slug: slugField.optional(),
      description: z.string().trim().max(300).optional(),
      icon: z.string().trim().max(10).optional(),
      sortOrder: z.number().int().min(0).optional(),
    })
    .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required.' }),
  params: z.object({ slug: z.string().min(1) }),
  query: z.object({}),
});

export const categorySlugParamSchema = z.object({
  body: z.object({}),
  params: z.object({ slug: z.string().min(1) }),
  query: z.object({}),
});
