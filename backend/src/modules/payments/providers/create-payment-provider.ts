import { env } from '../../../config/env';
import { logger } from '../../../config/logger';
import { MockPaymentProvider } from './mock-payment.provider';
import type { PaymentProvider } from './payment-provider';
import { UnavailablePaymentProvider } from './unavailable-payment.provider';

export type PaymentProviderResolution = {
  NODE_ENV: 'development' | 'test' | 'production';
  ALLOW_MOCK_PAYMENTS: boolean;
};

/**
 * Resolves the checkout/platform payment provider.
 * Development and test keep the simulated provider.
 * Production always fails closed (ALLOW_MOCK_PAYMENTS is rejected at boot).
 * No live acquirer is wired today.
 */
export function createCheckoutPaymentProvider(
  config: PaymentProviderResolution = env,
): PaymentProvider {
  if (config.NODE_ENV === 'production') {
    logger.warn(
      'Checkout payments are disabled: no live payment provider is configured. Requests will fail closed.',
    );
    return new UnavailablePaymentProvider();
  }

  return new MockPaymentProvider();
}
