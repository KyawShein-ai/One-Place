import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger, redactSensitiveLogMeta } from '../src/config/logger';

describe('payment log redaction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips card number, CVV, and confirmation codes from log meta', () => {
    const redacted = redactSensitiveLogMeta({
      paymentId: 'pay_1',
      cardNumber: '4111111111111111',
      cvv: '123',
      confirmationCode: '123456',
      nested: { pan: '4000000000000002', amount: 150_000 },
    }) as Record<string, unknown>;

    expect(redacted.paymentId).toBe('pay_1');
    expect(redacted.cardNumber).toBe('[redacted]');
    expect(redacted.cvv).toBe('[redacted]');
    expect(redacted.confirmationCode).toBe('[redacted]');
    expect((redacted.nested as Record<string, unknown>).pan).toBe('[redacted]');
    expect((redacted.nested as Record<string, unknown>).amount).toBe(150_000);
    expect(JSON.stringify(redacted)).not.toContain('4111111111111111');
    expect(JSON.stringify(redacted)).not.toContain('4000000000000002');
  });

  it('does not write sensitive payment fields to the logger', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logger.error('payment debug', {
      cardNumber: '4111111111111111',
      cvv: '999',
      paymentId: 'pay_log',
    });
    const written = spy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(written).toContain('pay_log');
    expect(written).toContain('[redacted]');
    expect(written).not.toContain('4111111111111111');
    expect(written).not.toContain('999');
  });
});
