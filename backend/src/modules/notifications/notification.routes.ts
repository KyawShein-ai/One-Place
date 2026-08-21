import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { NotificationController } from './notification.controller';
import {
  listNotificationReceiptsSchema,
  markAllNotificationReceiptsReadSchema,
  markNotificationReceiptReadSchema,
  registerDeviceTokenSchema,
  unregisterDeviceTokenSchema,
} from './notification.schemas';
import { NotificationService } from './notification.service';

const notificationService = new NotificationService();
const notificationController = new NotificationController(notificationService);

export const notificationRouter = Router();

notificationRouter.use(authenticate, requireActiveAccount, requireVerifiedEmail);

notificationRouter.get('/settings', notificationController.settings);

notificationRouter.post(
  '/device-token',
  validate(registerDeviceTokenSchema),
  notificationController.registerToken,
);
notificationRouter.delete(
  '/device-token',
  validate(unregisterDeviceTokenSchema),
  notificationController.unregisterToken,
);
notificationRouter.get(
  '/receipts',
  validate(listNotificationReceiptsSchema),
  notificationController.listReceipts,
);
notificationRouter.post(
  '/receipts/read-all',
  validate(markAllNotificationReceiptsReadSchema),
  notificationController.markAllRead,
);
notificationRouter.patch(
  '/receipts/:id/read',
  validate(markNotificationReceiptReadSchema),
  notificationController.markRead,
);
