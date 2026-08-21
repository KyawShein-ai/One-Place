import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

type MockVerificationState = {
  status: 'not_submitted' | 'pending' | 'verified' | 'rejected';
  rawText?: string;
  nrcNumber?: string;
  confidence?: number;
  rejectionReason?: string;
  verifiedAt?: Date;
};

type MockSellerVerificationState = {
  status: 'unverified' | 'pending' | 'verified' | 'rejected';
  requestedAt?: Date;
  reviewedAt?: Date;
  reviewNote?: string;
};

type MockUser = {
  _id: { toString: () => string };
  fullName: string;
  email: string;
  passwordHash: string;
  role: 'buyer' | 'seller' | 'admin';
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'DELETED';
  verifiedEmail: boolean;
  lastLoginAt?: Date;
  lastActiveAt?: Date;
  nrcVerification: MockVerificationState;
  sellerVerification: MockSellerVerificationState;
  createdAt: Date;
  updatedAt: Date;
};

vi.mock('../src/modules/users/user.repository', () => {
  class MockUserRepository {
    private users = new Map<string, MockUser>();

    constructor() {
      this.users.set('000000000000000000000001', {
        _id: { toString: () => '000000000000000000000001' },
        fullName: 'Aung Kyaw Min',
        email: 'seller.verify@oneplace.test',
        passwordHash: 'hash',
        role: 'buyer',
        status: 'ACTIVE',
        verifiedEmail: true,
        nrcVerification: { status: 'verified' },
        sellerVerification: { status: 'unverified' },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      this.users.set('000000000000000000000002', {
        _id: { toString: () => '000000000000000000000002' },
        fullName: 'Admin Reviewer',
        email: 'admin.verify@oneplace.test',
        passwordHash: 'hash',
        role: 'admin',
        status: 'ACTIVE',
        verifiedEmail: true,
        nrcVerification: { status: 'verified' },
        sellerVerification: { status: 'verified' },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      this.users.set('000000000000000000000003', {
        _id: { toString: () => '000000000000000000000003' },
        fullName: 'NRC Pending User',
        email: 'pending.verify@oneplace.test',
        passwordHash: 'hash',
        role: 'buyer',
        status: 'ACTIVE',
        verifiedEmail: true,
        nrcVerification: { status: 'not_submitted' },
        sellerVerification: { status: 'unverified' },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      this.users.set('000000000000000000000004', {
        _id: { toString: () => '000000000000000000000004' },
        fullName: 'Unverified Email User',
        email: 'unverified.verify@oneplace.test',
        passwordHash: 'hash',
        role: 'buyer',
        status: 'ACTIVE',
        verifiedEmail: false,
        nrcVerification: { status: 'verified' },
        sellerVerification: { status: 'unverified' },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    async findById(userId: string) {
      return this.users.get(userId) ?? null;
    }

    async touchLastActiveAt(userId: string) {
      const user = this.users.get(userId);
      if (user) {
        user.lastActiveAt = new Date();
        user.updatedAt = new Date();
      }
    }

    async touchLastActiveAtAndGet(userId: string) {
      const user = this.users.get(userId) ?? null;
      if (user) {
        user.lastActiveAt = new Date();
        user.updatedAt = new Date();
      }
      return user;
    }

    async markNrcVerificationPending(userId: string, rawText: string, nrcNumber: string, confidence: number) {
      const user = this.users.get(userId);
      if (user) {
        user.nrcVerification = {
          status: 'pending',
          rawText,
          nrcNumber,
          confidence,
        };
      }
    }

    async setNrcVerificationResult(userId: string, approved: boolean, note?: string) {
      const user = this.users.get(userId);
      if (user) {
        user.nrcVerification = approved
          ? { ...user.nrcVerification, status: 'verified', verifiedAt: new Date() }
          : { ...user.nrcVerification, status: 'rejected', rejectionReason: note ?? 'Rejected' };
      }
    }

    async setSellerVerificationStatus(
      userId: string,
      status: MockSellerVerificationState['status'],
      note?: string,
    ) {
      const user = this.users.get(userId);
      if (user) {
        user.sellerVerification = {
          status,
          requestedAt: status === 'pending' ? new Date() : user.sellerVerification.requestedAt,
          reviewedAt: status === 'verified' || status === 'rejected' ? new Date() : undefined,
          reviewNote: note,
        };
        if (status === 'verified') {
          user.role = 'seller';
        }
        if (status === 'unverified' || status === 'rejected') {
          user.role = 'buyer';
        }
      }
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

vi.mock('../src/modules/auth/session.repository', () => {
  class MockSessionRepository {
    async findById(sessionId: string) {
      const userBySid: Record<string, string> = {
        '0000000000000000000000a1': '000000000000000000000001',
        '0000000000000000000000a2': '000000000000000000000002',
        '0000000000000000000000a3': '000000000000000000000003',
        '0000000000000000000000a4': '000000000000000000000004',
      };
      const userId = userBySid[sessionId];
      if (!userId) return null;
      return {
        _id: { toString: () => sessionId },
        userId,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      };
    }

    async deleteById() {
      return undefined;
    }

    async touchSession() {
      return undefined;
    }
  }

  return { SessionRepository: MockSessionRepository };
});

vi.mock('jsonwebtoken', async () => {
  const actual = await vi.importActual<typeof import('jsonwebtoken')>('jsonwebtoken');
  const verify = (token: string) => {
    if (token === 'seller-token') {
      return {
        sub: '000000000000000000000001',
        email: 'seller.verify@oneplace.test',
        role: 'buyer',
        sid: '0000000000000000000000a1',
      };
    }
    if (token === 'admin-token') {
      return {
        sub: '000000000000000000000002',
        email: 'admin.verify@oneplace.test',
        role: 'admin',
        sid: '0000000000000000000000a2',
      };
    }
    if (token === 'pending-seller-token') {
      return {
        sub: '000000000000000000000003',
        email: 'pending.verify@oneplace.test',
        role: 'buyer',
        sid: '0000000000000000000000a3',
      };
    }
    if (token === 'unverified-token') {
      return {
        sub: '000000000000000000000004',
        email: 'unverified.verify@oneplace.test',
        role: 'buyer',
        sid: '0000000000000000000000a4',
      };
    }
    throw new Error('Invalid token');
  };

  const actualDefault = 'default' in actual
    ? (actual.default as Record<string, unknown>)
    : (actual as unknown as Record<string, unknown>);

  return {
    ...actual,
    default: {
      ...actualDefault,
      verify,
    },
    verify,
  };
});

describe('Verification module', () => {
  const app = createApp();

  it('allows a verified user to request seller verification and promotes role after admin approval', async () => {
    const sellerRequestResponse = await request(app)
      .post('/api/v1/verification/seller/request')
      .set('Authorization', 'Bearer seller-token')
      .send();

    expect(sellerRequestResponse.status).toBe(202);

    const reviewSellerResponse = await request(app)
      .patch('/api/v1/verification/admin/seller/review')
      .set('Authorization', 'Bearer admin-token')
      .send({ userId: '000000000000000000000001', approved: true, note: 'Approved for onboarding' });

    expect(reviewSellerResponse.status).toBe(200);

    const statusResponse = await request(app)
      .get('/api/v1/verification/status')
      .set('Authorization', 'Bearer seller-token');

    expect(statusResponse.status).toBe(200);
    expect(statusResponse.body.data.sellerVerification.status).toBe('verified');
  });

  it('blocks seller verification request before NRC approval', async () => {
    const sellerRequestResponse = await request(app)
      .post('/api/v1/verification/seller/request')
      .set('Authorization', 'Bearer pending-seller-token')
      .send();

    expect(sellerRequestResponse.status).toBe(400);
    expect(sellerRequestResponse.body.error.code).toBe('NRC_NOT_VERIFIED');
  });

  it('blocks seller verification routes for users with unverified email', async () => {
    const response = await request(app)
      .post('/api/v1/verification/seller/request')
      .set('Authorization', 'Bearer unverified-token')
      .send();

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('blocks admin review for non-admin token', async () => {
    const response = await request(app)
      .patch('/api/v1/verification/admin/nrc/review')
      .set('Authorization', 'Bearer seller-token')
      .send({ userId: '000000000000000000000001', approved: true });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});
