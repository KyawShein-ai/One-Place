import { Router } from 'express';
import { z } from 'zod';
import {
  authenticate,
  authorize,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { BusinessController } from './business.controller';

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;
const sellerGuard = [...guard, authorize(['seller', 'admin'])] as const;
const adminGuard = [...guard, authorize(['admin'])] as const;
const controller = new BusinessController();

export const businessRouter = Router();

businessRouter.get(
  '/stores',
  validate(
    z.object({
      body: z.object({}),
      params: z.object({}),
      query: z.object({
        page: z.preprocess(
          (v) => (v === undefined || v === '' ? 1 : Number(v)),
          z.number({ error: 'Page must be a number.' }).int().positive().max(500),
        ),
        limit: z.preprocess(
          (v) => (v === undefined || v === '' ? 20 : Number(v)),
          z.number({ error: 'Limit must be a number.' }).int().positive().max(50),
        ),
        category: z.string().trim().min(1).max(100).optional(),
        city: z.string().trim().max(100).optional(),
        verified: z.enum(['true', 'false']).optional(),
      }),
    }),
  ),
  controller.listStores,
);

businessRouter.get(
  '/stores/:sellerId/photo',
  validate(
    z.object({
      body: z.object({}),
      params: z.object({ sellerId: objectId }),
      query: z.object({}),
    }),
  ),
  controller.getStorePhoto,
);

businessRouter.get('/profile', ...sellerGuard, controller.getMine);
businessRouter.put(
  '/profile',
  ...sellerGuard,
  validate(
    z.object({
      body: z.object({
        storeName: z.string().trim().min(2).max(160),
        storeAddress: z.string().trim().min(5).max(400),
        city: z.string().trim().max(120).optional(),
        township: z.string().trim().max(120).optional(),
        longitude: z.number().min(-180).max(180).optional(),
        latitude: z.number().min(-90).max(90).optional(),
        storePhotoPath: z
          .string()
          .trim()
          .max(500)
          .refine((value) => value.startsWith('/uploads/private/'), 'Invalid document path.')
          .optional(),
        businessLicensePath: z
          .string()
          .trim()
          .max(500)
          .refine((value) => value.startsWith('/uploads/private/'), 'Invalid document path.')
          .optional(),
        nrcImagePath: z
          .string()
          .trim()
          .max(500)
          .refine((value) => value.startsWith('/uploads/private/'), 'Invalid document path.')
          .optional(),
        phone: z.string().trim().max(20).optional(),
      }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  controller.upsert,
);
businessRouter.post('/profile/submit', ...sellerGuard, controller.submit);

businessRouter.get('/admin/verifications', ...adminGuard, controller.adminList);
businessRouter.patch(
  '/admin/verifications/:id/review',
  ...adminGuard,
  validate(
    z.object({
      body: z.object({
        decision: z.enum(['approved', 'rejected']),
        note: z.string().trim().max(500).optional(),
      }),
      params: z.object({ id: objectId }),
      query: z.object({}),
    }),
  ),
  controller.adminReview,
);
