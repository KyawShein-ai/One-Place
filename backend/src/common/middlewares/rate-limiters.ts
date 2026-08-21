import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';

type LimiterOptions = {
  /** Production max requests per window. */
  productionLimit: number;
  message: string;
};

/**
 * Shared API rate limiter factory. Non-production defaults stay high so
 * integration suites are not flaky; dedicated tests construct limiters with
 * an explicit low limit.
 */
export function createApiRateLimiter(options: LimiterOptions) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'production' ? options.productionLimit : 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: options.message,
      },
    },
  });
}

export const checkoutPaymentRateLimiter = createApiRateLimiter({
  productionLimit: 40,
  message: 'Too many checkout or payment requests. Please try again later.',
});

export const uploadRateLimiter = createApiRateLimiter({
  productionLimit: 40,
  message: 'Too many upload requests. Please try again later.',
});

export const authIpRateLimiter = createApiRateLimiter({
  productionLimit: 60,
  message: 'Too many authentication requests. Please try again later.',
});

export const storeDiscoveryRateLimiter = createApiRateLimiter({
  productionLimit: 120,
  message: 'Too many store discovery requests. Please try again later.',
});

/** OCR / NRC submit — expensive CPU path. */
export const ocrSubmitRateLimiter = createApiRateLimiter({
  productionLimit: 20,
  message: 'Too many verification requests. Please try again later.',
});

/** Subscription & flash-drop payment initialize/process. */
export const platformPaymentRateLimiter = createApiRateLimiter({
  productionLimit: 40,
  message: 'Too many payment requests. Please try again later.',
});
