import { describe, expect, it } from 'vitest';
import { createCheckoutPaymentProvider } from '../src/modules/payments/providers/create-payment-provider';
import { MockPaymentProvider } from '../src/modules/payments/providers/mock-payment.provider';
import { UnavailablePaymentProvider } from '../src/modules/payments/providers/unavailable-payment.provider';

describe('createCheckoutPaymentProvider', () => {
  it('uses the mock provider in development', () => {
    const provider = createCheckoutPaymentProvider({
      NODE_ENV: 'development',
      ALLOW_MOCK_PAYMENTS: false,
    });
    expect(provider).toBeInstanceOf(MockPaymentProvider);
    expect(provider.name).toBe('internal_checkout');
  });

  it('uses the mock provider in test', () => {
    const provider = createCheckoutPaymentProvider({
      NODE_ENV: 'test',
      ALLOW_MOCK_PAYMENTS: false,
    });
    expect(provider).toBeInstanceOf(MockPaymentProvider);
  });

  it('fails closed in production when mock payments are not opted in', () => {
    const provider = createCheckoutPaymentProvider({
      NODE_ENV: 'production',
      ALLOW_MOCK_PAYMENTS: false,
    });
    expect(provider).toBeInstanceOf(UnavailablePaymentProvider);
    expect(provider.name).toBe('unavailable');
  });

  it('fails closed in production even if ALLOW_MOCK_PAYMENTS is true (boot should refuse)', () => {
    const provider = createCheckoutPaymentProvider({
      NODE_ENV: 'production',
      ALLOW_MOCK_PAYMENTS: true,
    });
    expect(provider).toBeInstanceOf(UnavailablePaymentProvider);
  });
});
