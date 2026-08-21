import { z } from 'zod';

/** Escape user text before embedding in a MongoDB `$regex`. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const stringQuery = z.string().max(200);

export const adminUsersQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    search: stringQuery.optional(),
    activityStatus: z.enum(['active', 'unactive']).optional(),
  }),
});

export const adminSellersQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    view: z.enum(['request', 'approved']).optional(),
    sellerType: z.enum(['personal', 'business']).optional(),
  }),
});

export const adminProductsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    search: stringQuery.optional(),
    status: z.enum(['active', 'sold', 'paused', 'deleted']).optional(),
    view: z.enum(['personal', 'business']).optional(),
  }),
});

export const adminPaymentsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    status: z
      .enum(['pending', 'processing', 'succeeded', 'failed', 'cancelled', 'expired'])
      .optional(),
  }),
});

export const adminSubscriptionsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    status: z.enum(['draft', 'pending', 'active', 'expired', 'cancelled']).optional(),
  }),
});

export const adminFlashDropsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    status: z.enum(['draft', 'pending_payment', 'active', 'expired', 'cancelled']).optional(),
  }),
});

export const adminReviewsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  }),
});

export const adminReportsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    status: z.enum(['open', 'under_review', 'resolved', 'dismissed']).optional(),
  }),
});

export const adminRevenueQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    from: z.string().max(40).optional(),
    to: z.string().max(40).optional(),
  }),
});

export const adminRevenueTransactionsQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    from: z.string().max(40).optional(),
    to: z.string().max(40).optional(),
  }),
});
