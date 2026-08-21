import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../common/errors/app-error';
import { extractIpAddress } from '../../common/utils/request-context';
import { normalizeEmail, normalizeMyanmarPhone } from '../../common/validation/account-validation';
import { logger } from '../../config/logger';
import { AuthThrottleRepository } from './auth-throttle.repository';

interface OtpRateLimitOptions {
  action: string;
  emailField?: string;
  phoneField?: string;
  maxAttempts?: number;
  windowMs?: number;
}

const authThrottleRepository = new AuthThrottleRepository();

export function otpRateLimitByScope(options: OtpRateLimitOptions) {
  const maxAttempts = options.maxAttempts ?? 5;
  const windowMs = options.windowMs ?? 15 * 60 * 1000;

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const body = req.body as Record<string, unknown>;
    const scopes: Array<{ scopeType: 'ip' | 'email' | 'phone'; scopeValue: string }> = [
      { scopeType: 'ip', scopeValue: extractIpAddress(req) },
    ];

    if (options.emailField) {
      const email = body[options.emailField];
      if (typeof email === 'string' && email.trim().length > 0) {
        scopes.push({ scopeType: 'email', scopeValue: normalizeEmail(email) });
      }
    }

    if (options.phoneField) {
      const phone = body[options.phoneField];
      if (typeof phone === 'string' && phone.trim().length > 0) {
        scopes.push({ scopeType: 'phone', scopeValue: normalizeMyanmarPhone(phone) });
      }
    }

    for (const scope of scopes) {
      const result = await authThrottleRepository.consume({
        action: options.action,
        scopeType: scope.scopeType,
        scopeValue: scope.scopeValue,
        maxAttempts,
        windowMs,
      });

      if (!result.allowed) {
        logger.warn('OTP rate limit exceeded', {
          action: options.action,
          scopeType: scope.scopeType,
          scopeValue: scope.scopeType === 'ip' ? scope.scopeValue : 'redacted',
          retryAfterSeconds: result.retryAfterSeconds,
        });

        next(new AppError(
          'Too many verification requests. Please try again later.',
          429,
          'RATE_LIMIT_EXCEEDED',
          { retryAfterSeconds: result.retryAfterSeconds },
        ));
        return;
      }
    }

    next();
  };
}
