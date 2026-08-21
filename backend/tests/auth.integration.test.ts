import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

type MockVerificationState = {
  status: 'not_submitted' | 'pending' | 'verified' | 'rejected';
  rawText?: string;
  nrcNumber?: string;
  confidence?: number;
  rejectionReason?: string;
  verifiedAt?: Date;
  nrcImagePath?: string;
};

type MockSellerVerificationState = {
  status: 'unverified' | 'pending' | 'verified' | 'rejected';
  requestedAt?: Date;
  reviewedAt?: Date;
  reviewNote?: string;
  faceImagePath?: string;
};

type MockUser = {
  _id: { toString: () => string };
  fullName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: 'buyer' | 'seller' | 'admin';
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'DELETED';
  verifiedEmail: boolean;
  profileImageUrl?: string;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  lastLoginAt?: Date;
  lastActiveAt?: Date;
  nrcVerification: MockVerificationState;
  sellerVerification: MockSellerVerificationState;
  createdAt: Date;
  updatedAt: Date;
};

type CreateUserInput = {
  fullName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role?: 'buyer' | 'seller' | 'admin';
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'DELETED';
  verifiedEmail?: boolean;
  profileImageUrl?: string;
  acceptedTermsAt?: Date;
  acceptedPrivacyPolicyAt?: Date;
};

type PendingRegistration = {
  _id: { toString: () => string };
  fullName: string;
  phone: string;
  email: string;
  passwordHash: string;
  otpHash: string;
  acceptedTermsAt: Date;
  acceptedPrivacyPolicyAt: Date;
  expiresAt: Date;
  resendAvailableAt: Date;
  failedAttempts: number;
};

type PasswordResetRequest = {
  id: string;
  userId: string;
  otpHash?: string;
  resetTokenHash?: string;
  expiresAt: Date;
  resendAvailableAt: Date;
  failedAttempts: number;
};

type SessionRecord = {
  _id: { toString: () => string };
  userId: { toString: () => string };
  deviceId: string;
  deviceName: string;
  platform: string;
  ipAddress: string;
  refreshTokenHash: string;
  previousRefreshTokenHash?: string;
  expiresAt: Date;
  createdAt: Date;
  lastActiveAt: Date;
  updatedAt: Date;
};

const mailerSendMock = vi.fn(async () => undefined);

vi.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: () => ({
      sendMail: mailerSendMock,
    }),
  },
}));

vi.mock('../src/modules/users/user.repository', () => {
  const { hashSync } = require('bcryptjs') as typeof import('bcryptjs');
  const users = new Map<string, MockUser>();
  const resetRequests = new Map<string, PasswordResetRequest>();

  users.set('000000000000000000000099', {
    _id: { toString: () => '000000000000000000000099' },
    fullName: 'Inactive User',
    email: 'inactive@oneplace.test',
    phone: '95911111111',
    passwordHash: hashSync('StrongPass1!', 12),
    role: 'buyer',
    status: 'INACTIVE',
    verifiedEmail: true,
    failedLoginAttempts: 0,
    lastLoginAt: new Date(Date.now() - (40 * 24 * 60 * 60 * 1000)),
    lastActiveAt: new Date(Date.now() - (40 * 24 * 60 * 60 * 1000)),
    nrcVerification: { status: 'not_submitted' },
    sellerVerification: { status: 'unverified' },
    createdAt: new Date(Date.now() - (60 * 24 * 60 * 60 * 1000)),
    updatedAt: new Date(),
  });

  class MockUserRepository {
    async create(input: CreateUserInput) {
      const id = `${users.size + 1}`.padStart(24, '0');
      const user: MockUser = {
        _id: { toString: () => id },
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        passwordHash: input.passwordHash,
        role: input.role ?? 'buyer',
        status: input.status ?? 'ACTIVE',
        verifiedEmail: input.verifiedEmail ?? true,
        profileImageUrl: input.profileImageUrl,
        failedLoginAttempts: 0,
        lockedUntil: undefined,
        lastLoginAt: undefined,
        lastActiveAt: undefined,
        nrcVerification: { status: 'not_submitted' },
        sellerVerification: { status: 'unverified' },
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      users.set(id, user);
      return user;
    }

    async findById(userId: string) {
      return users.get(userId) ?? null;
    }

    async findByEmail(email: string) {
      return [...users.values()].find((user) => user.email === email.toLowerCase()) ?? null;
    }

    async findByPhone(phone: string) {
      return [...users.values()].find((user) => user.phone === phone) ?? null;
    }

    async updatePassword(userId: string, passwordHash: string) {
      const user = users.get(userId);
      if (user) {
        user.passwordHash = passwordHash;
        user.updatedAt = new Date();
      }
    }

    async recordFailedLoginAttempt(userId: string, failedAttempts: number, lockedUntil?: Date) {
      const user = users.get(userId);
      if (user) {
        user.failedLoginAttempts = failedAttempts;
        user.lockedUntil = lockedUntil;
        user.updatedAt = new Date();
      }
    }

    async resetLoginAttempts(userId: string) {
      const user = users.get(userId);
      if (user) {
        user.failedLoginAttempts = 0;
        user.lockedUntil = undefined;
        user.updatedAt = new Date();
      }
    }

    async recordSuccessfulLogin(userId: string) {
      const user = users.get(userId);
      if (user) {
        const now = new Date();
        user.failedLoginAttempts = 0;
        user.lockedUntil = undefined;
        user.status = 'ACTIVE';
        user.lastLoginAt = now;
        user.lastActiveAt = now;
        user.updatedAt = now;
      }
    }

    async touchLastActiveAt(userId: string) {
      const user = users.get(userId);
      if (user) {
        user.lastActiveAt = new Date();
        user.updatedAt = new Date();
      }
    }

    async touchLastActiveAtAndGet(userId: string) {
      const user = users.get(userId) ?? null;
      if (user) {
        user.lastActiveAt = new Date();
        user.updatedAt = new Date();
      }
      return user;
    }

    async upsertPasswordResetOtp(userId: string, otpHash: string, expiresAt: Date, resendAvailableAt: Date) {
      const existing = [...resetRequests.values()].find((item) => item.userId === userId);
      const id = existing?.id ?? `${resetRequests.size + 1}`.padStart(24, '0');
      resetRequests.set(id, {
        id,
        userId,
        otpHash,
        expiresAt,
        resendAvailableAt,
        failedAttempts: 0,
      });
    }

    async getPasswordResetRequestByUserId(userId: string) {
      return [...resetRequests.values()].find((item) => item.userId === userId) ?? null;
    }

    async incrementPasswordResetOtpAttempts(requestId: string, failedAttempts: number) {
      const request = resetRequests.get(requestId);
      if (request) {
        request.failedAttempts = failedAttempts;
      }
    }

    async activatePasswordResetSession(requestId: string, resetTokenHash: string, expiresAt: Date) {
      const request = resetRequests.get(requestId);
      if (request) {
        request.otpHash = undefined;
        request.resetTokenHash = resetTokenHash;
        request.expiresAt = expiresAt;
        request.failedAttempts = 0;
      }
    }

    async getValidPasswordResetSession(userId: string, resetTokenHash: string) {
      const request = [...resetRequests.values()].find(
        (item) => item.userId === userId && item.resetTokenHash === resetTokenHash,
      );
      return request ? { id: request.id } : null;
    }

    async deletePasswordResetRequest(requestId: string) {
      resetRequests.delete(requestId);
    }
  }

  return { UserRepository: MockUserRepository };
});

vi.mock('../src/modules/audit/audit-log.repository', () => {
  class MockAuditLogRepository {
    async create() {
      return undefined;
    }
  }

  return { AuditLogRepository: MockAuditLogRepository };
});

vi.mock('../src/modules/auth/pending-registration.repository', () => {
  const registrations = new Map<string, PendingRegistration>();

  class MockPendingRegistrationRepository {
    async findByEmail(email: string) {
      return [...registrations.values()].find((item) => item.email === email.toLowerCase()) ?? null;
    }

    async findByPhone(phone: string) {
      return [...registrations.values()].find((item) => item.phone === phone) ?? null;
    }

    async create(input: Omit<PendingRegistration, '_id' | 'failedAttempts'>) {
      const id = `${registrations.size + 1}`.padStart(24, '0');
      const registration: PendingRegistration = {
        _id: { toString: () => id },
        ...input,
        failedAttempts: 0,
      };
      registrations.set(id, registration);
      return registration;
    }

    async updateOtp(id: string, input: { otpHash: string; expiresAt: Date; resendAvailableAt: Date }) {
      const registration = registrations.get(id);
      if (registration) {
        registration.otpHash = input.otpHash;
        registration.expiresAt = input.expiresAt;
        registration.resendAvailableAt = input.resendAvailableAt;
        registration.failedAttempts = 0;
      }
    }

    async incrementAttempts(id: string, failedAttempts: number) {
      const registration = registrations.get(id);
      if (registration) {
        registration.failedAttempts = failedAttempts;
      }
    }

    async deleteById(id: string) {
      registrations.delete(id);
    }
  }

  return { PendingRegistrationRepository: MockPendingRegistrationRepository };
});

vi.mock('../src/modules/auth/auth-throttle.repository', () => {
  const entries = new Map<string, { attemptCount: number; windowExpiresAt: Date }>();

  class MockAuthThrottleRepository {
    async consume(input: {
      action: string;
      scopeType: 'ip' | 'email' | 'phone';
      scopeValue: string;
      maxAttempts: number;
      windowMs: number;
    }) {
      if (input.scopeType === 'ip') {
        return { allowed: true, retryAfterSeconds: 0 };
      }

      const key = `${input.action}:${input.scopeType}:${input.scopeValue}`;
      const now = new Date();
      const existing = entries.get(key);

      if (!existing || existing.windowExpiresAt <= now) {
        entries.set(key, {
          attemptCount: 1,
          windowExpiresAt: new Date(now.getTime() + input.windowMs),
        });
        return { allowed: true, retryAfterSeconds: 0 };
      }

      if (existing.attemptCount >= input.maxAttempts) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((existing.windowExpiresAt.getTime() - now.getTime()) / 1000)),
        };
      }

      existing.attemptCount += 1;
      entries.set(key, existing);
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }

  return { AuthThrottleRepository: MockAuthThrottleRepository };
});

vi.mock('../src/modules/auth/session.repository', () => {
  const sessions = new Map<string, SessionRecord>();

  class MockSessionRepository {
    async upsertSession(input: {
      userId: string;
      deviceId: string;
      deviceName: string;
      platform: string;
      ipAddress: string;
      refreshTokenHash: string;
      expiresAt: Date;
    }) {
      const existing = [...sessions.values()].find(
        (session) => session.userId.toString() === input.userId && session.deviceId === input.deviceId,
      );
      const id = existing?._id.toString() ?? `${sessions.size + 1}`.padStart(24, '0');
      const now = new Date();
      const session: SessionRecord = {
        _id: { toString: () => id },
        userId: { toString: () => input.userId },
        deviceId: input.deviceId,
        deviceName: input.deviceName,
        platform: input.platform,
        ipAddress: input.ipAddress,
        refreshTokenHash: input.refreshTokenHash,
        expiresAt: input.expiresAt,
        createdAt: existing?.createdAt ?? now,
        lastActiveAt: now,
        updatedAt: now,
      };
      sessions.set(id, session);
      return session;
    }

    async findById(sessionId: string) {
      return sessions.get(sessionId) ?? null;
    }

    async findByRefreshTokenHash(refreshTokenHash: string) {
      return [...sessions.values()].find((session) => session.refreshTokenHash === refreshTokenHash) ?? null;
    }

    async findByPreviousRefreshTokenHash(previousRefreshTokenHash: string) {
      return (
        [...sessions.values()].find(
          (session) => session.previousRefreshTokenHash === previousRefreshTokenHash,
        ) ?? null
      );
    }

    async touchSession(sessionId: string, ipAddress: string) {
      const session = sessions.get(sessionId);
      if (session) {
        session.lastActiveAt = new Date();
        session.ipAddress = ipAddress;
        session.updatedAt = new Date();
      }
    }

    async rotateSession(
      sessionId: string,
      previousRefreshTokenHash: string,
      refreshTokenHash: string,
      expiresAt: Date,
      ipAddress: string,
      deviceName?: string,
      platform?: string,
    ) {
      const session = sessions.get(sessionId);
      if (session) {
        session.previousRefreshTokenHash = previousRefreshTokenHash;
        session.refreshTokenHash = refreshTokenHash;
        session.expiresAt = expiresAt;
        session.ipAddress = ipAddress;
        session.lastActiveAt = new Date();
        session.updatedAt = new Date();
        if (deviceName != null && deviceName.length > 0) {
          session.deviceName = deviceName;
        }
        if (platform != null && platform.length > 0) {
          session.platform = platform;
        }
      }
    }

    async deleteById(sessionId: string) {
      sessions.delete(sessionId);
    }

    async deleteByUserId(userId: string) {
      for (const [sessionId, session] of sessions.entries()) {
        if (session.userId.toString() === userId) {
          sessions.delete(sessionId);
        }
      }
    }

    async listByUserId(userId: string) {
      return [...sessions.values()]
        .filter((session) => session.userId.toString() === userId && session.expiresAt > new Date())
        .sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime());
    }
  }

  return { SessionRepository: MockSessionRepository };
});

describe('Auth module', () => {
  const app = createApp();

  beforeEach(() => {
    mailerSendMock.mockClear();
  });

  async function extractLatestOtp(): Promise<string> {
    const firstMailCall = mailerSendMock.mock.calls.at(-1) as unknown[] | undefined;
    const mailPayload = (firstMailCall != null && firstMailCall.length > 0
      ? firstMailCall[0]
      : { text: '' }) as { text: string };
    const otpMatch = mailPayload.text.match(/(\d{6})/);
    return otpMatch?.[1] ?? '';
  }

  async function registerAndVerify(input: {
    fullName: string;
    phone: string;
    email: string;
    password: string;
  }) {
    const registerResponse = await request(app).post('/api/v1/auth/register').send({
      ...input,
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });
    expect(registerResponse.status).toBe(202);

    const otp = await extractLatestOtp();
    const verifyResponse = await request(app).post('/api/v1/auth/register/verify-otp').send({
      email: input.email,
      otp,
    });
    expect(verifyResponse.status).toBe(201);
  }

  async function login(input: {
    email: string;
    password: string;
    deviceId?: string;
    deviceName?: string;
    platform?: string;
  }) {
    return request(app).post('/api/v1/auth/login').send(input);
  }

  it('validates Myanmar phone format on registration', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Phone Test',
      phone: '12ab45',
      email: 'phone@test.com',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validates malformed email on registration', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Email Test',
      phone: '0912345678',
      email: 'abc@gmail..com',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects disposable email providers on registration', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Disposable Email User',
      phone: '0912345679',
      email: 'user@tempmail.com',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects weak passwords on registration', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Weak Password User',
      phone: '0912345680',
      email: 'weak-password@oneplace.test',
      password: 'password',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires terms and privacy acceptance on registration', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Consent User',
      phone: '0912345681',
      email: 'consent@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: false,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('normalizes email and phone during registration', async () => {
    await registerAndVerify({
      fullName: 'Normalized User',
      phone: '09 12345681',
      email: 'NORMALIZED@ONEPLACE.TEST',
      password: 'OnePlace@2026',
    });

    const loginResponse = await request(app).post('/api/v1/auth/login').send({
      email: 'normalized@oneplace.test',
      password: 'OnePlace@2026',
    });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.data.user.email).toBe('normalized@oneplace.test');
    expect(loginResponse.body.data.user.phone).toBe('95912345681');
    expect(loginResponse.body.data.user.profileImageUrl).toContain('dicebear');
    expect(loginResponse.body.data.user.profileImageUrl).toContain('/png');
  });

  it('registers with OTP and blocks login until verification succeeds', async () => {
    const registerResponse = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Pending User',
      phone: '0912345682',
      email: 'pending@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(registerResponse.status).toBe(202);
    expect(mailerSendMock).toHaveBeenCalledTimes(1);

    const loginBeforeVerify = await request(app).post('/api/v1/auth/login').send({
      email: 'pending@oneplace.test',
      password: 'StrongPass1!',
    });

    expect(loginBeforeVerify.status).toBe(401);

    const otp = await extractLatestOtp();
    const verifyResponse = await request(app).post('/api/v1/auth/register/verify-otp').send({
      email: 'pending@oneplace.test',
      otp,
    });

    expect(verifyResponse.status).toBe(201);

    const loginAfterVerify = await request(app).post('/api/v1/auth/login').send({
      email: 'pending@oneplace.test',
      password: 'StrongPass1!',
    });

    expect(loginAfterVerify.status).toBe(200);
    expect(loginAfterVerify.body.data.user.role).toBe('buyer');
    expect(loginAfterVerify.body.data.refreshToken).toBeTruthy();
  });

  it('rejects duplicate email for active accounts', async () => {
    await registerAndVerify({
      fullName: 'Existing User',
      phone: '0912345683',
      email: 'existing@oneplace.test',
      password: 'StrongPass1!',
    });

    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Duplicate Email',
      phone: '0912345684',
      email: 'existing@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('REGISTRATION_FAILED');
    expect(response.body.error.message).toBe('Unable to create account.');
  });

  it('rejects duplicate phone after Myanmar normalization', async () => {
    await registerAndVerify({
      fullName: 'Existing Phone User',
      phone: '0912345685',
      email: 'phone-existing@oneplace.test',
      password: 'StrongPass1!',
    });

    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Duplicate Phone',
      phone: '95912345685',
      email: 'newphone@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('REGISTRATION_FAILED');
    expect(response.body.error.message).toBe('Unable to create account.');
  });

  it('rejects duplicate pending registration attempts', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Pending Duplicate',
      phone: '0912345686',
      email: 'pending-duplicate@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    const response = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Pending Duplicate 2',
      phone: '0912345686',
      email: 'pending-duplicate@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('REGISTRATION_FAILED');
    expect(response.body.error.message).toBe('Unable to create account.');
  });

  it('enforces resend cooldown for registration OTP', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Cooldown User',
      phone: '0912345687',
      email: 'cooldown@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    const response = await request(app).post('/api/v1/auth/register/resend-otp').send({
      email: 'cooldown@oneplace.test',
    });

    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('OTP_RESEND_NOT_ALLOWED');
  });

  it('rejects expired registration OTP', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Expired User',
      phone: '0912345688',
      email: 'expired@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    const otp = await extractLatestOtp();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() + (6 * 60 * 1000)));

    const response = await request(app).post('/api/v1/auth/register/verify-otp').send({
      email: 'expired@oneplace.test',
      otp,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REGISTRATION_OTP_EXPIRED');

    vi.useRealTimers();
  });

  it('rejects invalid registration OTP', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Invalid Otp User',
      phone: '0912345689',
      email: 'invalid-registration-otp@oneplace.test',
      password: 'StrongPass1!',
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
    });

    const response = await request(app).post('/api/v1/auth/register/verify-otp').send({
      email: 'invalid-registration-otp@oneplace.test',
      otp: '000000',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REGISTRATION_OTP');
  });

  it('revives inactive accounts on successful login', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'inactive@oneplace.test',
      password: 'StrongPass1!',
    });

    expect(response.status).toBe(200);
    expect(response.body.data.accessToken).toBeTruthy();
    expect(response.body.data.user.status).toBe('ACTIVE');
  });

  it('locks the account after five failed login attempts', async () => {
    await registerAndVerify({
      fullName: 'Locked User',
      phone: '0912345690',
      email: 'locked@oneplace.test',
      password: 'StrongPass1!',
    });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app).post('/api/v1/auth/login').send({
        email: 'locked@oneplace.test',
        password: 'WrongPass1!',
      });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(response.body.error.message).toBe('Invalid email or password.');
    }

    const lockedResponse = await request(app).post('/api/v1/auth/login').send({
      email: 'locked@oneplace.test',
      password: 'WrongPass1!',
    });

    expect(lockedResponse.status).toBe(423);
    expect(lockedResponse.body.error.code).toBe('ACCOUNT_LOCKED');

    const blockedValidPassword = await request(app).post('/api/v1/auth/login').send({
      email: 'locked@oneplace.test',
      password: 'StrongPass1!',
    });

    expect(blockedValidPassword.status).toBe(423);
    expect(blockedValidPassword.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('rate limits forgot-password OTP requests by email scope', async () => {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await request(app).post('/api/v1/auth/forgot-password/request-otp').send({
        email: 'unknown@oneplace.test',
      });
      expect(response.status).toBe(200);
    }

    const blockedResponse = await request(app).post('/api/v1/auth/forgot-password/request-otp').send({
      email: 'unknown@oneplace.test',
    });

    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('returns profile for authenticated user', async () => {
    await registerAndVerify({
      fullName: 'Profile User',
      phone: '0912345696',
      email: 'profile@oneplace.test',
      password: 'StrongPass1!',
    });

    const loginResponse = await request(app).post('/api/v1/auth/login').send({
      email: 'profile@oneplace.test',
      password: 'StrongPass1!',
    });

    const token = loginResponse.body.data.accessToken as string;

    const meResponse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(meResponse.status).toBe(200);
    expect(meResponse.body.data.email).toBe('profile@oneplace.test');
    expect(meResponse.body.data.verifiedEmail).toBe(true);
    expect(meResponse.body.data.status).toBe('ACTIVE');
    expect(meResponse.body.data.profileImageUrl).toContain('dicebear');
    expect(meResponse.body.data.profileImageUrl).toContain('/png');
  });

  it('rotates refresh token and revokes the session family on reuse', async () => {
    await registerAndVerify({
      fullName: 'Refresh User',
      phone: '0912345697',
      email: 'refresh@oneplace.test',
      password: 'StrongPass1!',
    });

    const loginResponse = await login({
      email: 'refresh@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-refresh-1',
      deviceName: 'Pixel 8',
      platform: 'android',
    });

    expect(loginResponse.status).toBe(200);
    const firstRefreshToken = loginResponse.body.data.refreshToken as string;
    const firstAccessToken = loginResponse.body.data.accessToken as string;

    const refreshResponse = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: firstRefreshToken,
      deviceId: 'device-refresh-1',
      deviceName: 'Pixel 8',
      platform: 'android',
    });

    expect(refreshResponse.status).toBe(200);
    const secondRefreshToken = refreshResponse.body.data.refreshToken as string;
    const secondAccessToken = refreshResponse.body.data.accessToken as string;
    expect(secondRefreshToken).toBeTruthy();
    expect(secondRefreshToken).not.toBe(firstRefreshToken);

    const reuseResponse = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: firstRefreshToken,
      deviceId: 'device-refresh-1',
      deviceName: 'Pixel 8',
      platform: 'android',
    });

    expect(reuseResponse.status).toBe(401);
    expect(reuseResponse.body.error.code).toBe('INVALID_SESSION');

    // After reuse detection, the rotated session family is revoked.
    const stolenRefresh = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: secondRefreshToken,
      deviceId: 'device-refresh-1',
      deviceName: 'Pixel 8',
      platform: 'android',
    });
    expect(stolenRefresh.status).toBe(401);

    const stolenAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${secondAccessToken}`);
    expect(stolenAccess.status).toBe(401);

    const oldAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);
    expect(oldAccess.status).toBe(401);
  });

  it('does not expose NRC rawText or verification paths on login or refresh', async () => {
    await registerAndVerify({
      fullName: 'Privacy User',
      phone: '0912345711',
      email: 'privacy-nrc@oneplace.test',
      password: 'StrongPass1!',
    });

    // Seed sensitive verification fields on the user document via repository mock internals:
    // login/refresh must still strip them at the response boundary.
    const { UserRepository } = await import('../src/modules/users/user.repository');
    const repo = new UserRepository();
    const user = await repo.findByEmail('privacy-nrc@oneplace.test');
    expect(user).toBeTruthy();
    if (user) {
      user.nrcVerification = {
        status: 'pending',
        rawText: 'SECRET_OCR_RAW_TEXT',
        nrcNumber: '12/ABC(N)123456',
        nrcImagePath: '/uploads/private/abc/nrc.jpg',
        confidence: 0.9,
      };
      user.sellerVerification = {
        status: 'pending',
        faceImagePath: '/uploads/private/abc/face.jpg',
        requestedAt: new Date(),
      };
    }

    const loginResponse = await login({
      email: 'privacy-nrc@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-privacy',
      deviceName: 'Pixel',
      platform: 'android',
    });
    expect(loginResponse.status).toBe(200);
    const loginUser = loginResponse.body.data.user;
    expect(loginUser.nrcVerification).toEqual({ status: 'pending' });
    expect(loginUser.sellerVerification).toEqual({ status: 'pending' });
    expect(JSON.stringify(loginResponse.body)).not.toContain('SECRET_OCR_RAW_TEXT');
    expect(JSON.stringify(loginResponse.body)).not.toContain('nrcImagePath');
    expect(JSON.stringify(loginResponse.body)).not.toContain('faceImagePath');
    expect(JSON.stringify(loginResponse.body)).not.toContain('12/ABC(N)123456');

    const refreshResponse = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: loginResponse.body.data.refreshToken,
      deviceId: 'device-privacy',
      deviceName: 'Pixel',
      platform: 'android',
    });
    expect(refreshResponse.status).toBe(200);
    const refreshUser = refreshResponse.body.data.user;
    expect(refreshUser.nrcVerification).toEqual({ status: 'pending' });
    expect(refreshUser.sellerVerification).toEqual({ status: 'pending' });
    expect(JSON.stringify(refreshResponse.body)).not.toContain('SECRET_OCR_RAW_TEXT');
    expect(JSON.stringify(refreshResponse.body)).not.toContain('/uploads/private');
  });

  it('lists active sessions for the authenticated user', async () => {
    await registerAndVerify({
      fullName: 'Session User',
      phone: '0912345698',
      email: 'sessions@oneplace.test',
      password: 'StrongPass1!',
    });

    await login({
      email: 'sessions@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-a',
      deviceName: 'Pixel A',
      platform: 'android',
    });

    const secondLogin = await login({
      email: 'sessions@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-b',
      deviceName: 'Chrome on Windows',
      platform: 'browser',
    });

    const accessToken = secondLogin.body.data.accessToken as string;
    const sessionsResponse = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(sessionsResponse.status).toBe(200);
    expect(sessionsResponse.body.data).toHaveLength(2);
    expect(sessionsResponse.body.data[0].isCurrent).toBe(true);
  });

  it('logs out only the current device session', async () => {
    await registerAndVerify({
      fullName: 'Logout User',
      phone: '0912345699',
      email: 'logout@oneplace.test',
      password: 'StrongPass1!',
    });

    const currentLogin = await login({
      email: 'logout@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-current',
      deviceName: 'Current Device',
      platform: 'android',
    });

    const otherLogin = await login({
      email: 'logout@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-other',
      deviceName: 'Other Device',
      platform: 'browser',
    });

    const currentAccessToken = currentLogin.body.data.accessToken as string;
    const otherAccessToken = otherLogin.body.data.accessToken as string;

    const logoutResponse = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${currentAccessToken}`)
      .send();

    expect(logoutResponse.status).toBe(200);

    const currentMeResponse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${currentAccessToken}`);

    expect(currentMeResponse.status).toBe(401);

    const otherMeResponse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${otherAccessToken}`);

    expect(otherMeResponse.status).toBe(200);
  });

  it('logs out all device sessions', async () => {
    await registerAndVerify({
      fullName: 'Logout All User',
      phone: '0912345700',
      email: 'logout-all@oneplace.test',
      password: 'StrongPass1!',
    });

    const firstLogin = await login({
      email: 'logout-all@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-1',
      deviceName: 'Device 1',
      platform: 'android',
    });

    const secondLogin = await login({
      email: 'logout-all@oneplace.test',
      password: 'StrongPass1!',
      deviceId: 'device-2',
      deviceName: 'Device 2',
      platform: 'browser',
    });

    const firstAccessToken = firstLogin.body.data.accessToken as string;
    const secondAccessToken = secondLogin.body.data.accessToken as string;

    const logoutAllResponse = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${firstAccessToken}`)
      .send();

    expect(logoutAllResponse.status).toBe(200);

    const firstMeResponse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);
    const secondMeResponse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${secondAccessToken}`);

    expect(firstMeResponse.status).toBe(401);
    expect(secondMeResponse.status).toBe(401);
  });

  it('keeps forgot-password OTP flow working', async () => {
    await registerAndVerify({
      fullName: 'Reset User',
      phone: '0912345701',
      email: 'reset@oneplace.test',
      password: 'StrongPass1!',
    });

    const requestOtpResponse = await request(app).post('/api/v1/auth/forgot-password/request-otp').send({
      email: 'reset@oneplace.test',
    });

    expect(requestOtpResponse.status).toBe(200);
    const otp = await extractLatestOtp();

    const verifyOtpResponse = await request(app).post('/api/v1/auth/forgot-password/verify-otp').send({
      email: 'reset@oneplace.test',
      otp,
    });

    expect(verifyOtpResponse.status).toBe(200);
    expect(verifyOtpResponse.body.data.resetToken).toBeTruthy();

    const resetResponse = await request(app).post('/api/v1/auth/reset-password').send({
      email: 'reset@oneplace.test',
      resetToken: verifyOtpResponse.body.data.resetToken,
      password: 'NewStrongPass1!',
    });

    expect(resetResponse.status).toBe(200);

    const loginResponse = await request(app).post('/api/v1/auth/login').send({
      email: 'reset@oneplace.test',
      password: 'NewStrongPass1!',
    });

    expect(loginResponse.status).toBe(200);
  });
});
