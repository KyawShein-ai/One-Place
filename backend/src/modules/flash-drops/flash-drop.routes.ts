import { Router } from 'express';
import { z } from 'zod';
import {
  authenticate,
  authorize,
  optionalAuthenticate,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { platformPaymentRateLimiter } from '../../common/middlewares/rate-limiters';
import { validate } from '../../common/middlewares/validate';
import { platformProcessPaymentSchema } from '../payments/payment.schemas';
import { FlashDropController } from './flash-drop.controller';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;
const sellerGuard = [...guard, authorize(['seller', 'admin'])] as const;
const controller = new FlashDropController();

const activeFeedQuerySchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    limit: z.coerce.number().int().min(1).max(50).optional(),
  }),
});

export const flashDropRouter = Router();

flashDropRouter.get('/packages', ...guard, controller.listPackages);
flashDropRouter.get(
  '/active',
  optionalAuthenticate,
  validate(activeFeedQuerySchema),
  controller.activeFeed,
);
flashDropRouter.get('/', ...sellerGuard, controller.listMine);
flashDropRouter.post(
  '/',
  ...sellerGuard,
  validate(
    z.object({
      body: z.object({
        productId: objectId,
        packageId: objectId,
        discountPercent: z.coerce.number().int().min(1).max(99),
      }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  controller.create,
);
flashDropRouter.get(
  '/:id/receipt',
  ...sellerGuard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.receipt,
);
flashDropRouter.post(
  '/:id/cancel',
  ...sellerGuard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.cancel,
);
flashDropRouter.post(
  '/:id/payments/initialize',
  ...sellerGuard,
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
flashDropRouter.get(
  '/:id',
  ...sellerGuard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.getMine,
);
flashDropRouter.post(
  '/payments/process',
  ...sellerGuard,
  platformPaymentRateLimiter,
  validate(platformProcessPaymentSchema),
  controller.processPayment,
);
