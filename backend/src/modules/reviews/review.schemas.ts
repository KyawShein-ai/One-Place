import { z } from 'zod';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);

export const productParamSchema = z.object({
  body: z.object({}),
  params: z.object({ productId: objectId }),
  query: z.object({
    page: z.preprocess((v) => (v == null ? 1 : Number(v)), z.number().int().positive()).optional(),
    limit: z.preprocess((v) => (v == null ? 20 : Number(v)), z.number().int().positive().max(50)).optional(),
  }),
});

export const setReactionSchema = z.object({
  body: z.object({
    reaction: z.union([z.enum(['like', 'unlike']), z.null()]),
  }),
  params: z.object({ productId: objectId }),
  query: z.object({}),
});

export const addCommentSchema = z.object({
  body: z.object({
    comment: z.string().trim().min(1).max(1000),
  }),
  params: z.object({ productId: objectId }),
  query: z.object({}),
});
