import { z } from 'zod';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id.');

const selectedOptionSchema = z.object({
  name: z.string().min(1).max(80),
  value: z.string().min(1).max(120),
});

export const deliverySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(100),
  township: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createBuyNowCheckoutSchema = z.object({
  body: z.object({
    productId: objectId,
    quantity: z.number().int().min(1).max(99).default(1),
    selectedOptions: z.array(selectedOptionSchema).max(8).optional(),
    delivery: deliverySchema,
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const createCartCheckoutSchema = z.object({
  body: z.object({
    delivery: deliverySchema,
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const getCheckoutSchema = z.object({
  body: z.object({}),
  params: z.object({
    checkoutId: objectId,
  }),
  query: z.object({}),
});
