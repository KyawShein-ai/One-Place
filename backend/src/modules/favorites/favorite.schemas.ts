import { z } from 'zod';

export const listFavoritesSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.preprocess((v) => Number(v), z.number().int().positive().default(1)).optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(100).default(20)).optional(),
  }),
});

export const favoriteProductParamSchema = z.object({
  body: z.object({}),
  params: z.object({
    productId: z.string().min(1),
  }),
  query: z.object({}),
});
