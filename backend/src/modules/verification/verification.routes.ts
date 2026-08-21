import { Router } from 'express';
import { authenticate, authorize, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { ocrSubmitRateLimiter } from '../../common/middlewares/rate-limiters';
import { validate } from '../../common/middlewares/validate';
import { AuditLogRepository } from '../audit/audit-log.repository';
import { AuditLogService } from '../audit/audit-log.service';
import { UserRepository } from '../users/user.repository';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';
import { getOcrProvider } from './ocr';
import { requestSellerSchema, reviewNrcSchema, reviewSellerSchema, submitNrcSchema } from './verification.schemas';

const userRepository = new UserRepository();
const verificationService = new VerificationService(
  userRepository,
  getOcrProvider(),
  new AuditLogService(new AuditLogRepository()),
);
const verificationController = new VerificationController(verificationService);

export const verificationRouter = Router();

verificationRouter.get(
  '/status',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  verificationController.status,
);
verificationRouter.post(
  '/nrc/submit',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  ocrSubmitRateLimiter,
  validate(submitNrcSchema),
  verificationController.submitNrc,
);
verificationRouter.post(
  '/seller/request',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(requestSellerSchema),
  verificationController.requestSellerVerification,
);
verificationRouter.patch(
  '/admin/nrc/review',
  authenticate,
  requireActiveAccount,
  authorize(['admin']),
  validate(reviewNrcSchema),
  verificationController.reviewNrc,
);
verificationRouter.patch(
  '/admin/seller/review',
  authenticate,
  requireActiveAccount,
  authorize(['admin']),
  validate(reviewSellerSchema),
  verificationController.reviewSellerVerification,
);
