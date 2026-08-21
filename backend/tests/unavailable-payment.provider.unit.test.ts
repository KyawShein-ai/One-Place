import { describe, expect, it } from 'vitest';
import { AppError } from '../src/common/errors/app-error';
import {
  PAYMENT_PROVIDER_UNAVAILABLE_CODE,
  UnavailablePaymentProvider,
} from '../src/modules/payments/providers/unavailable-payment.provider';

describe('UnavailablePaymentProvider', () => {
  const provider = new UnavailablePaymentProvider();

  const initRequest = {
    amount: 1000,
    currency: 'MMK',
    method: 'card' as const,
    transactionId: 'TXN_TEST',
    idempotencyKey: 'idem-unavailable',
    buyerId: 'buyer',
    checkoutSessionId: 'checkout',
  };

  it('refuses to initialize a simulated payment session', async () => {
    await expect(provider.initialize(initRequest)).rejects.toMatchObject({
      code: PAYMENT_PROVIDER_UNAVAILABLE_CODE,
      statusCode: 503,
    });
    await expect(provider.initialize(initRequest)).rejects.toBeInstanceOf(AppError);
  });

  it('does not authorize a process attempt', async () => {
    const result = await provider.process({
      amount: 1000,
      currency: 'MMK',
      transactionId: 'TXN_TEST',
      providerReference: 'CHK_NONE',
      expiresAt: new Date(Date.now() + 60_000),
      input: {
        method: 'card',
        cardNumber: '4111111111111111',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'Test Buyer',
      },
    });
    expect(result.outcome).toBe('failed');
    if (result.outcome === 'failed') {
      expect(result.failureCode).toBe(PAYMENT_PROVIDER_UNAVAILABLE_CODE);
    }
  });
});
