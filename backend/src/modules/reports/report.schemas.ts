import { z } from 'zod';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);

export const BUYER_PRODUCT_REPORT_REASONS = [
  'scam_or_fraud',
  'counterfeit',
  'prohibited_item',
  'misleading_listing',
  'inappropriate_content',
  'wrong_product',
  'other',
] as const;

export type BuyerProductReportReason = (typeof BUYER_PRODUCT_REPORT_REASONS)[number];

export const createProductReportSchema = z.object({
  body: z.object({
    reason: z.enum(BUYER_PRODUCT_REPORT_REASONS),
    details: z.string().trim().max(1000).optional(),
  }),
  params: z.object({
    productId: objectId,
  }),
  query: z.object({}),
});
