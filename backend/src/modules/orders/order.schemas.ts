import { z } from 'zod';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id.');

export const listOrdersSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.preprocess((v) => Number(v), z.number().int().positive().default(1)).optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(50).default(20)).optional(),
    status: z
      .enum([
        'pending',
        'confirmed',
        'processing',
        'shipped',
        'delivered',
        'cancelled',
        'active',
        'delivered_history',
      ])
      .optional(),
  }),
});

export const orderIdParamSchema = z.object({
  body: z.object({}),
  params: z.object({
    orderId: objectId,
  }),
  query: z.object({}),
});

export const updateSellerOrderStatusSchema = z.object({
  body: z.object({
    status: z.enum(['processing', 'shipped', 'delivered', 'cancelled']),
  }),
  params: z.object({
    orderId: objectId,
  }),
  query: z.object({}),
});
