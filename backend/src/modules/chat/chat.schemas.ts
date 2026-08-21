import { z } from 'zod';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id.');

export const openConversationSchema = z.object({
  body: z
    .object({
      sellerId: objectId.optional(),
      productId: objectId.optional(),
      orderId: objectId.optional(),
    })
    .refine((v) => Boolean(v.sellerId || v.productId || v.orderId), {
      message: 'Provide sellerId, productId, or orderId.',
    }),
  params: z.object({}),
  query: z.object({}),
});

export const listConversationsSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.preprocess((v) => Number(v), z.number().int().positive().default(1)).optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(50).default(20)).optional(),
  }),
});

export const conversationIdParamSchema = z.object({
  body: z.object({}),
  params: z.object({
    conversationId: objectId,
  }),
  query: z.object({}),
});

export const listMessagesSchema = z.object({
  body: z.object({}),
  params: z.object({
    conversationId: objectId,
  }),
  query: z.object({
    before: z.string().datetime().optional(),
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(100).default(50)).optional(),
  }),
});

export const sendTextMessageSchema = z.object({
  body: z.object({
    text: z.string().trim().min(1).max(2000),
    clientMessageId: z.string().trim().min(8).max(80).optional(),
  }),
  params: z.object({
    conversationId: objectId,
  }),
  query: z.object({}),
});

export const sendImageMessageSchema = z.object({
  body: z.object({
    imagePath: z.string().trim().min(1).max(500),
    caption: z.string().trim().max(500).optional(),
    clientMessageId: z.string().trim().min(8).max(80).optional(),
  }),
  params: z.object({
    conversationId: objectId,
  }),
  query: z.object({}),
});

export const sendMediaMessageSchema = z.object({
  body: z.object({
    text: z.string().trim().max(2000).optional(),
    imagePaths: z.array(z.string().trim().min(1).max(500)).min(1).max(3),
    clientMessageId: z.string().trim().min(8).max(80).optional(),
  }),
  params: z.object({
    conversationId: objectId,
  }),
  query: z.object({}),
});
