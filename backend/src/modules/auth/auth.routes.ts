import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { NodemailerEmailService } from '../../common/services/email.service';
import { env } from '../../config/env';
import { AuditLogRepository } from '../audit/audit-log.repository';
import { AuditLogService } from '../audit/audit-log.service';
import { UserRepository } from '../users/user.repository';
import { UserService } from '../users/user.service';
import { AuthController } from './auth.controller';
import { otpRateLimitByScope } from './auth-rate-limit.middleware';
import { AuthService } from './auth.service';
import { PendingRegistrationRepository } from './pending-registration.repository';
import { SessionRepository } from './session.repository';
import {
  loginSchema,
  refreshSessionSchema,
  registerSchema,
  resendRegistrationOtpSchema,
  requestPasswordResetOtpSchema,
  resetPasswordSchema,
  verifyPasswordResetOtpSchema,
  verifyRegistrationOtpSchema,
} from './auth.schemas';

const otpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'production' ? 20 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
});

const userRepository = new UserRepository();
const pendingRegistrationRepository = new PendingRegistrationRepository();
const sessionRepository = new SessionRepository();
const auditLogService = new AuditLogService(new AuditLogRepository());
const userService = new UserService(userRepository);
const emailService = new NodemailerEmailService();
const authService = new AuthService(
  userRepository,
  pendingRegistrationRepository,
  sessionRepository,
  emailService,
  auditLogService,
);
const authController = new AuthController(authService, userService);

export const authRouter = Router();

authRouter.post(
  '/register',
  otpRateLimiter,
  validate(registerSchema),
  otpRateLimitByScope({
    action: 'register_otp_request',
    emailField: 'email',
    phoneField: 'phone',
    maxAttempts: env.OTP_RATE_LIMIT_MAX_ATTEMPTS,
    windowMs: env.OTP_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  }),
  authController.register,
);
authRouter.post(
  '/register/resend-otp',
  otpRateLimiter,
  validate(resendRegistrationOtpSchema),
  otpRateLimitByScope({
    action: 'register_otp_resend',
    emailField: 'email',
    maxAttempts: env.OTP_RATE_LIMIT_MAX_ATTEMPTS,
    windowMs: env.OTP_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  }),
  authController.resendRegistrationOtp,
);
authRouter.post('/register/verify-otp', otpRateLimiter, validate(verifyRegistrationOtpSchema), authController.verifyRegistrationOtp);
authRouter.post('/login', validate(loginSchema), authController.login);
authRouter.post('/admin/login', validate(loginSchema), authController.adminLogin);
authRouter.get(
  '/admin/csrf',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authController.adminCsrf,
);
authRouter.post(
  '/admin/logout',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authController.adminLogout,
);
authRouter.post('/refresh', validate(refreshSessionSchema), authController.refreshSession);
authRouter.post('/logout', authenticate, requireActiveAccount, requireVerifiedEmail, authController.logout);
authRouter.post('/logout-all', authenticate, requireActiveAccount, requireVerifiedEmail, authController.logoutAll);
authRouter.get('/sessions', authenticate, requireActiveAccount, requireVerifiedEmail, authController.listSessions);
authRouter.post(
  '/forgot-password/request-otp',
  otpRateLimiter,
  validate(requestPasswordResetOtpSchema),
  otpRateLimitByScope({
    action: 'forgot_password_otp_request',
    emailField: 'email',
    maxAttempts: env.OTP_RATE_LIMIT_MAX_ATTEMPTS,
    windowMs: env.OTP_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  }),
  authController.requestPasswordResetOtp,
);
authRouter.post(
  '/forgot-password/resend-otp',
  otpRateLimiter,
  validate(requestPasswordResetOtpSchema),
  otpRateLimitByScope({
    action: 'forgot_password_otp_resend',
    emailField: 'email',
    maxAttempts: env.OTP_RATE_LIMIT_MAX_ATTEMPTS,
    windowMs: env.OTP_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  }),
  authController.resendPasswordResetOtp,
);
authRouter.post('/forgot-password/verify-otp', otpRateLimiter, validate(verifyPasswordResetOtpSchema), authController.verifyPasswordResetOtp);
authRouter.post('/reset-password', otpRateLimiter, validate(resetPasswordSchema), authController.resetPassword);
authRouter.get('/me', authenticate, requireActiveAccount, requireVerifiedEmail, authController.me);
