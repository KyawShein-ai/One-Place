import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { env } from '../../config/env';
import { AlertController } from './alert.controller';
import { AlertRepository } from './alert.repository';
import {
  createAlertSchema,
  getAlertSchema,
  listAlertsSchema,
  updateAlertSchema,
} from './alert.schemas';
import { AlertService } from './alert.service';

const alertRepository = new AlertRepository();
const alertService = new AlertService(alertRepository);
const alertController = new AlertController(alertService);

const createAlertLimiter = rateLimit({
  windowMs: env.ALERT_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  max: env.ALERT_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'ALERT_RATE_LIMITED',
      message: 'Too many alerts created. Please try again later.',
    },
  },
});

export const alertRouter = Router();

alertRouter.use(authenticate, requireActiveAccount, requireVerifiedEmail);

alertRouter.get('/', validate(listAlertsSchema), alertController.list);
alertRouter.get('/:id', validate(getAlertSchema), alertController.get);
alertRouter.post('/', createAlertLimiter, validate(createAlertSchema), alertController.create);
alertRouter.patch('/:id', validate(updateAlertSchema), alertController.update);
alertRouter.delete('/:id', validate(getAlertSchema), alertController.remove);
