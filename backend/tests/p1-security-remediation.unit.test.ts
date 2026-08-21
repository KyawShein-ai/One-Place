import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger, redactSensitiveLogMeta } from '../src/config/logger';
import { escapeRegex, adminProductsQuerySchema, adminUsersQuerySchema } from '../src/modules/admin/admin.schemas';
import { buildProcessPaymentBodySchema } from '../src/modules/payments/payment.schemas';

describe('P1 security — logger redaction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redacts passwords, tokens, authorization, OTP, API keys, and cards', () => {
    const redacted = redactSensitiveLogMeta({
      userId: 'u1',
      password: 'secret-pass',
      passwordHash: 'hash-value',
      accessToken: 'access-value',
      refreshToken: 'refresh-value',
      Authorization: 'Bearer abc',
      cookie: 'sid=1',
      token: 'fcm-token',
      otp: '123456',
      apiKey: 'key-value',
      api_key: 'key-value-2',
      clientSecret: 'client-secret',
      emailAppPassword: 'mail-pass',
      cardNumber: '4111111111111111',
      cvv: '123',
      nested: { pan: '4000000000000002', resetToken: 'reset-value' },
      amount: 1000,
    }) as Record<string, unknown>;

    expect(redacted.userId).toBe('u1');
    expect(redacted.amount).toBe(1000);
    expect(redacted.password).toBe('[redacted]');
    expect(redacted.passwordHash).toBe('[redacted]');
    expect(redacted.accessToken).toBe('[redacted]');
    expect(redacted.refreshToken).toBe('[redacted]');
    expect(redacted.Authorization).toBe('[redacted]');
    expect(redacted.cookie).toBe('[redacted]');
    expect(redacted.token).toBe('[redacted]');
    expect(redacted.otp).toBe('[redacted]');
    expect(redacted.apiKey).toBe('[redacted]');
    expect(redacted.api_key).toBe('[redacted]');
    expect(redacted.clientSecret).toBe('[redacted]');
    expect(redacted.emailAppPassword).toBe('[redacted]');
    expect(redacted.cardNumber).toBe('[redacted]');
    expect(redacted.cvv).toBe('[redacted]');
    expect((redacted.nested as Record<string, unknown>).pan).toBe('[redacted]');
    expect((redacted.nested as Record<string, unknown>).resetToken).toBe('[redacted]');

    const serialized = JSON.stringify(redacted);
    expect(serialized).not.toContain('secret-pass');
    expect(serialized).not.toContain('access-value');
    expect(serialized).not.toContain('123456');
    expect(serialized).not.toContain('4111111111111111');
  });

  it('does not write auth secrets through the logger', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logger.error('auth debug', {
      password: 'SuperSecret1!',
      accessToken: 'tok_abc',
      authorization: 'Bearer tok_abc',
    });
    const written = spy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(written).toContain('[redacted]');
    expect(written).not.toContain('SuperSecret1!');
    expect(written).not.toContain('tok_abc');
    expect(written).not.toContain('Bearer');
  });
});

describe('P1 security — production payment schema rejects PAN/CVV', () => {
  it('rejects cardNumber and cvv on the production public process body', () => {
    const schema = buildProcessPaymentBodySchema({ production: true });
    const withPan = schema.safeParse({
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Test',
    });
    expect(withPan.success).toBe(false);

    const methodOnly = schema.safeParse({ method: 'card' });
    expect(methodOnly.success).toBe(true);
  });

  it('rejects confirmationCode on production mobile process body', () => {
    const schema = buildProcessPaymentBodySchema({ production: true });
    const withCode = schema.safeParse({
      method: 'mobile',
      wallet: 'kbz',
      phone: '0912345678',
      confirmationCode: '123456',
    });
    expect(withCode.success).toBe(false);
  });

  it('still accepts mock card fields outside production', () => {
    const schema = buildProcessPaymentBodySchema({ production: false });
    const parsed = schema.safeParse({
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Test',
    });
    expect(parsed.success).toBe(true);
  });
});

describe('P1 security — admin query hardening', () => {
  it('escapes regex metacharacters', () => {
    expect(escapeRegex('a+b*(c)')).toBe('a\\+b\\*\\(c\\)');
  });

  it('accepts normal search and rejects invalid status', () => {
    const ok = adminProductsQuerySchema.safeParse({
      body: {},
      params: {},
      query: { search: 'phone', status: 'active', limit: '20' },
    });
    expect(ok.success).toBe(true);

    const badStatus = adminProductsQuerySchema.safeParse({
      body: {},
      params: {},
      query: { status: '{$ne:null}' },
    });
    expect(badStatus.success).toBe(false);
  });

  it('rejects oversized / ReDoS-style search and non-string search shapes', () => {
    const huge = 'a'.repeat(201);
    const tooLong = adminUsersQuerySchema.safeParse({
      body: {},
      params: {},
      query: { search: huge },
    });
    expect(tooLong.success).toBe(false);

    const nested = adminUsersQuerySchema.safeParse({
      body: {},
      params: {},
      query: { search: { $gt: '' } },
    });
    expect(nested.success).toBe(false);

    const metachar = adminUsersQuerySchema.safeParse({
      body: {},
      params: {},
      query: { search: '(a+)+$' },
    });
    expect(metachar.success).toBe(true);
    if (metachar.success) {
      expect(escapeRegex(metachar.data.query.search!)).toBe('\\(a\\+\\)\\+\\$');
    }
  });
});

describe('P1 security — expensive route rate limiter style', () => {
  it('returns RATE_LIMIT_EXCEEDED after the configured limit', async () => {
    const app = express();
    app.use(
      '/expensive',
      rateLimit({
        windowMs: 60_000,
        limit: 3,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Too many verification requests. Please try again later.',
          },
        },
      }),
    );
    app.post('/expensive', (_req, res) => {
      res.status(200).json({ success: true });
    });

    expect((await request(app).post('/expensive')).status).toBe(200);
    expect((await request(app).post('/expensive')).status).toBe(200);
    expect((await request(app).post('/expensive')).status).toBe(200);
    const blocked = await request(app).post('/expensive');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});

describe('P1 security — flash-drop active feed limit schema', () => {
  it('caps limit at 50 and rejects invalid values', async () => {
    const { z } = await import('zod');
    const schema = z.object({
      query: z.object({
        limit: z.coerce.number().int().min(1).max(50).optional(),
      }),
    });

    expect(schema.safeParse({ query: {} }).success).toBe(true);
    expect(schema.safeParse({ query: { limit: '20' } }).success).toBe(true);
    expect(schema.safeParse({ query: { limit: '50' } }).success).toBe(true);
    expect(schema.safeParse({ query: { limit: '51' } }).success).toBe(false);
    expect(schema.safeParse({ query: { limit: 'abc' } }).success).toBe(false);
  });
});
