import { describe, expect, it } from 'vitest';
import { MockPaymentProvider } from '../src/modules/payments/providers/mock-payment.provider';

describe('MockPaymentProvider', () => {
  const provider = new MockPaymentProvider();

  async function createSession() {
    return provider.initialize({
      amount: 1000,
      currency: 'MMK',
      method: 'card',
      transactionId: 'TXN_TEST',
      idempotencyKey: `idem-test-${Math.random().toString(36).slice(2)}`,
      buyerId: 'buyer',
      checkoutSessionId: 'checkout',
    });
  }

  it('initializes a pending payment session', async () => {
    const session = await createSession();
    expect(session.provider).toBe('internal_checkout');
    expect(session.providerReference).toMatch(/^CHK_/);
    expect(session.status).toBe('pending');
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('approves a valid card payment', async () => {
    const session = await createSession();
    const result = await provider.process({
      amount: 1000,
      currency: 'MMK',
      transactionId: 'TXN_TEST',
      providerReference: session.providerReference,
      expiresAt: session.expiresAt,
      input: {
        method: 'card',
        cardNumber: '4111111111111111',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'Test Buyer',
      },
    });
    expect(result.outcome).toBe('succeeded');
    if (result.outcome === 'succeeded') {
      expect(result.cardLast4).toBe('1111');
    }
  });

  it('declines card ending in 0002', async () => {
    const session = await createSession();
    const result = await provider.process({
      amount: 1000,
      currency: 'MMK',
      transactionId: 'TXN_TEST',
      providerReference: session.providerReference,
      expiresAt: session.expiresAt,
      input: {
        method: 'card',
        cardNumber: '4000000000000002',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'Test Buyer',
      },
    });
    expect(result.outcome).toBe('failed');
  });

  it('approves mobile payment with confirmation 123456', async () => {
    const session = await createSession();
    const result = await provider.process({
      amount: 1000,
      currency: 'MMK',
      transactionId: 'TXN_TEST',
      providerReference: session.providerReference,
      expiresAt: session.expiresAt,
      input: {
        method: 'mobile',
        wallet: 'kbz',
        phone: '0912345678',
        confirmationCode: '123456',
      },
    });
    expect(result.outcome).toBe('succeeded');
  });

  it('rejects expired sessions', async () => {
    const session = await createSession();
    const result = await provider.process({
      amount: 1000,
      currency: 'MMK',
      transactionId: 'TXN_TEST',
      providerReference: session.providerReference,
      expiresAt: new Date(Date.now() - 1000),
      input: {
        method: 'card',
        cardNumber: '4111111111111111',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'Test Buyer',
      },
    });
    expect(result.outcome).toBe('expired');
  });
});
