import { Router } from 'express';
import { z } from 'zod';
import {
  authenticate,
  authorize,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { AdminController } from './admin.controller';
import {
  adminFlashDropsQuerySchema,
  adminPaymentsQuerySchema,
  adminProductsQuerySchema,
  adminReportsQuerySchema,
  adminRevenueQuerySchema,
  adminRevenueTransactionsQuerySchema,
  adminReviewsQuerySchema,
  adminSellersQuerySchema,
  adminSubscriptionsQuerySchema,
  adminUsersQuerySchema,
} from './admin.schemas';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
const adminGuard = [
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['admin']),
] as const;
const controller = new AdminController();

export const adminRouter = Router();

adminRouter.get('/users', ...adminGuard, validate(adminUsersQuerySchema), controller.users);
adminRouter.get(
  '/users/:id',
  ...adminGuard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.userDetail,
);
adminRouter.patch(
  '/users/:id/status',
  ...adminGuard,
  validate(
    z.object({
      body: z.object({
        status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'DELETED']),
      }),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.updateUserStatus,
);
adminRouter.get('/sellers', ...adminGuard, validate(adminSellersQuerySchema), controller.sellers);
adminRouter.get('/products', ...adminGuard, validate(adminProductsQuerySchema), controller.products);
adminRouter.get('/payments', ...adminGuard, validate(adminPaymentsQuerySchema), controller.payments);
adminRouter.get(
  '/subscriptions',
  ...adminGuard,
  validate(adminSubscriptionsQuerySchema),
  controller.subscriptions,
);
adminRouter.get(
  '/flash-drops',
  ...adminGuard,
  validate(adminFlashDropsQuerySchema),
  controller.flashDrops,
);
adminRouter.get('/reviews', ...adminGuard, validate(adminReviewsQuerySchema), controller.reviews);
adminRouter.get('/reports', ...adminGuard, validate(adminReportsQuerySchema), controller.reports);
adminRouter.patch(
  '/reports/:id',
  ...adminGuard,
  validate(
    z.object({
      body: z.object({
        status: z.enum(['resolved', 'dismissed']),
        note: z.string().trim().max(1000).optional(),
      }),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.resolveReport,
);
adminRouter.get('/revenue', ...adminGuard, validate(adminRevenueQuerySchema), controller.getRevenue);
adminRouter.get(
  '/revenue/transactions',
  ...adminGuard,
  validate(adminRevenueTransactionsQuerySchema),
  controller.revenueTransactions,
);
