import { z } from 'zod';
import { env } from '../../config/env';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id.');

/**
 * Non-production mock payment fields. Never persist or log these values.
 * Production schemas reject PAN/CVV/confirmation codes entirely.
 */
const mockCardProcessFields = {
  method: z.literal('card'),
  cardNumber: z.string().min(12).max(23),
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int().min(2024).max(2100),
  cvv: z.string().regex(/^\d{3,4}$/),
  holderName: z.string().trim().min(2).max(80),
} as const;

const mockMobileProcessFields = {
  method: z.literal('mobile'),
  wallet: z.enum(['kbz', 'wave', 'other']),
  phone: z.string().min(8).max(20),
  confirmationCode: z.string().min(4).max(12),
} as const;

/** Production: method only — any PAN/CVV/confirmation fields are rejected by .strict(). */
const productionCardProcess = z
  .object({
    method: z.literal('card'),
  })
  .strict();

const productionMobileProcess = z
  .object({
    method: z.literal('mobile'),
    wallet: z.enum(['kbz', 'wave', 'other']),
    phone: z.string().min(8).max(20),
  })
  .strict();

export function buildProcessPaymentBodySchema(options?: {
  includePaymentId?: boolean;
  /** Override for unit tests; defaults to NODE_ENV === 'production'. */
  production?: boolean;
}) {
  const includePaymentId = options?.includePaymentId ?? false;
  const production = options?.production ?? env.NODE_ENV === 'production';

  if (production) {
    const card = includePaymentId
      ? productionCardProcess.extend({ paymentId: objectId })
      : productionCardProcess;
    const mobile = includePaymentId
      ? productionMobileProcess.extend({ paymentId: objectId })
      : productionMobileProcess;
    return z.discriminatedUnion('method', [card, mobile]);
  }

  const card = z.object(
    includePaymentId
      ? { paymentId: objectId, ...mockCardProcessFields }
      : { ...mockCardProcessFields },
  );
  const mobile = z.object(
    includePaymentId
      ? { paymentId: objectId, ...mockMobileProcessFields }
      : { ...mockMobileProcessFields },
  );
  return z.discriminatedUnion('method', [card, mobile]);
}

export const initializePaymentSchema = z.object({
  body: z.object({
    checkoutSessionId: objectId,
    method: z.enum(['card', 'mobile']),
    idempotencyKey: z.string().trim().min(8).max(80),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const processPaymentSchema = z.object({
  body: buildProcessPaymentBodySchema(),
  params: z.object({
    paymentId: objectId,
  }),
  query: z.object({}),
});

export const paymentIdParamSchema = z.object({
  body: z.object({}),
  params: z.object({
    paymentId: objectId,
  }),
  query: z.object({}),
});

/** Platform payments (subscriptions / flash-drops) put paymentId in the body. */
export const platformProcessPaymentSchema = z.object({
  body: buildProcessPaymentBodySchema({ includePaymentId: true }),
  params: z.object({}),
  query: z.object({}),
});
