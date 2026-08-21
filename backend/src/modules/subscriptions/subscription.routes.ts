import { Router } from 'express';
import { z } from 'zod';
import {
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { platformPaymentRateLimiter } from '../../common/middlewares/rate-limiters';
import { validate } from '../../common/middlewares/validate';
import { platformProcessPaymentSchema } from '../payments/payment.schemas';
import { SubscriptionController } from './subscription.controller';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;
const controller = new SubscriptionController();

export const subscriptionRouter = Router();

subscriptionRouter.get('/plans', ...guard, controller.listPlans);
subscriptionRouter.get('/', ...guard, controller.listMine);
subscriptionRouter.post(
  '/',
  ...guard,
  validate(
    z.object({
      body: z.object({ planId: objectId }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  controller.start,
);
subscriptionRouter.get(
  '/:id/receipt',
  ...guard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.receipt,
);
subscriptionRouter.post(
  '/:id/cancel',
  ...guard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.cancel,
);
subscriptionRouter.post(
  '/:id/payments/initialize',
  ...guard,
  platformPaymentRateLimiter,
  validate(
    z.object({
      body: z.object({
        method: z.enum(['card', 'mobile']),
        idempotencyKey: z.string().trim().min(8).max(80),
      }),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.initPayment,
);
subscriptionRouter.get(
  '/:id',
  ...guard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.getMine,
);
subscriptionRouter.post(
  '/payments/process',
  ...guard,
  platformPaymentRateLimiter,
  validate(platformProcessPaymentSchema),
  controller.processPayment,
);
