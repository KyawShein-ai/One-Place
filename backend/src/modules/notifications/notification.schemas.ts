import { z } from 'zod';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid id format.');

export const registerDeviceTokenSchema = z.object({
  body: z.object({
    token: z.string().trim().min(10).max(512),
    platform: z.enum(['android', 'ios', 'web', 'unknown']).optional(),
    deviceId: z.string().trim().max(200).optional(),
    appVersion: z.string().trim().max(40).optional(),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const unregisterDeviceTokenSchema = z.object({
  body: z.object({
    token: z.string().trim().min(10).max(512),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const listNotificationReceiptsSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    limit: z.preprocess((v) => Number(v), z.number().int().positive().max(100).default(30)).optional(),
    cursor: z.string().trim().min(1).max(512).optional(),
  }),
});

export const markNotificationReceiptReadSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectIdSchema }),
  query: z.object({}),
});

export const markAllNotificationReceiptsReadSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({}),
});
