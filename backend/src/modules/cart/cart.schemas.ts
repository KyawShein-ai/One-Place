import { z } from 'zod';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id.');

const selectedOptionSchema = z.object({
  name: z.string().min(1).max(80),
  value: z.string().min(1).max(120),
});

export const listCartSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({}),
});

export const addCartItemSchema = z.object({
  body: z.object({
    productId: objectId,
    quantity: z.number().int().min(1).max(99).default(1),
    selectedOptions: z.array(selectedOptionSchema).max(8).optional(),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const updateCartItemSchema = z.object({
  body: z.object({
    quantity: z.number().int().min(1).max(99),
    variantKey: z.string().max(500).optional(),
  }),
  params: z.object({
    productId: objectId,
  }),
  query: z.object({
    variantKey: z.string().max(500).optional(),
  }),
});

export const removeCartItemSchema = z.object({
  body: z.object({}),
  params: z.object({
    productId: objectId,
  }),
  query: z.object({
    variantKey: z.string().max(500).optional(),
  }),
});

export const clearCartSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({}),
});
