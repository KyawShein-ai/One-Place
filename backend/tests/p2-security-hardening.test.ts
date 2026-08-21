import { createServer } from 'http';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_CSRF_HEADER,
  adminAccessCookieOptions,
  createAdminCsrfToken,
  verifyAdminCsrfToken,
} from '../src/modules/auth/admin-auth-cookies';
import { isEligibleChatSocketUser } from '../src/modules/chat/chat.realtime';
import { assertSafeUploadPath } from '../src/modules/chat/chat.service';
import { isAllowedProductImageUrl } from '../src/common/utils/public-upload-path';
import { createProductSchema, updateProductSchema } from '../src/modules/products/product.schemas';
import { UserModel } from '../src/modules/users/user.model';
import { UserSessionModel } from '../src/modules/auth/session.model';
import { hashToken, createSecureToken } from '../src/common/utils/crypto';
import * as jwt from 'jsonwebtoken';
import { env } from '../src/config/env';
import bcrypt from 'bcryptjs';
import { attachChatRealtime } from '../src/modules/chat/chat.realtime';
import { io as ioClient, type Socket } from 'socket.io-client';

describe('P2-1 socket email eligibility', () => {
  it('allows ACTIVE verified users', () => {
    expect(isEligibleChatSocketUser({ status: 'ACTIVE', verifiedEmail: true })).toBe(true);
  });

  it('rejects unverified and inactive users', () => {
    expect(isEligibleChatSocketUser({ status: 'ACTIVE', verifiedEmail: false })).toBe(false);
    expect(isEligibleChatSocketUser({ status: 'SUSPENDED', verifiedEmail: true })).toBe(false);
    expect(isEligibleChatSocketUser(null)).toBe(false);
  });
});

describe('P2-1 private upload paths', () => {
  it('rejects private paths for products and allows public uploads', () => {
    expect(isAllowedProductImageUrl('/uploads/2026-01/a.jpg')).toBe(true);
    expect(isAllowedProductImageUrl('/uploads/private/abc/nrc.jpg')).toBe(false);
    expect(isAllowedProductImageUrl('https://cdn.example/x.jpg')).toBe(true);

    const create = createProductSchema.safeParse({
      body: {
        title: 'Phone Case Soft',
        description: 'A sturdy protective case',
        price: 1000,
        quantity: 1,
        category: 'electronics',
        condition: 'new',
        images: ['/uploads/private/u1/doc.jpg'],
      },
      params: {},
      query: {},
    });
    expect(create.success).toBe(false);

    const update = updateProductSchema.safeParse({
      body: { images: ['/uploads/private/u1/doc.jpg'] },
      params: { id: '64a000000000000000000001' },
      query: {},
    });
    expect(update.success).toBe(false);
  });

  it('rejects private paths in chat media helpers', () => {
    expect(() => assertSafeUploadPath('/uploads/2026-01/a.jpg')).not.toThrow();
    try {
      assertSafeUploadPath('/uploads/private/x/a.jpg');
      expect.fail('expected throw');
    } catch (error) {
      expect(error).toMatchObject({ code: 'PRIVATE_PATH_NOT_ALLOWED', statusCode: 400 });
    }
  });
});

describe('P2-1 admin cookie options', () => {
  it('uses HttpOnly SameSite=None and Secure in production shape', () => {
    const opts = adminAccessCookieOptions();
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe('none');
    expect(opts.path).toBe('/');
    // NODE_ENV=test → Secure false for local http; production sets Secure true.
    expect(opts.secure).toBe(env.NODE_ENV === 'production');
  });

  it('verifies synchronizer CSRF tokens', () => {
    const token = createAdminCsrfToken('sid1', 'user1');
    expect(verifyAdminCsrfToken(token, 'sid1', 'user1')).toBe(true);
    expect(verifyAdminCsrfToken(token, 'sid1', 'other')).toBe(false);
    expect(verifyAdminCsrfToken(undefined, 'sid1', 'user1')).toBe(false);
  });
});

describe('P2-1 admin cookie auth integration', () => {
  let mongo: MongoMemoryServer;
  const app = createApp();
  const adminId = new Types.ObjectId();
  const buyerId = new Types.ObjectId();
  const password = 'StrongPass1!';

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    await Promise.all([UserModel.deleteMany({}), UserSessionModel.deleteMany({})]);
    const passwordHash = await bcrypt.hash(password, 12);
    await UserModel.create([
      {
        _id: adminId,
        fullName: 'Admin User',
        email: 'admin-p2@oneplace.test',
        phone: '959911110001',
        passwordHash,
        role: 'admin',
        status: 'ACTIVE',
        verifiedEmail: true,
        failedLoginAttempts: 0,
        nrcVerification: { status: 'not_submitted' },
        sellerVerification: { status: 'unverified' },
      },
      {
        _id: buyerId,
        fullName: 'Buyer User',
        email: 'buyer-p2@oneplace.test',
        phone: '959911110002',
        passwordHash,
        role: 'buyer',
        status: 'ACTIVE',
        verifiedEmail: true,
        failedLoginAttempts: 0,
        nrcVerification: { status: 'not_submitted' },
        sellerVerification: { status: 'unverified' },
      },
    ]);
  });

  it('sets httpOnly admin cookie without returning access tokens and enforces CSRF', async () => {
    const login = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'admin-p2@oneplace.test',
      password,
      deviceId: 'admin-device-1',
      deviceName: 'Admin Web',
      platform: 'admin-web',
    });

    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeUndefined();
    expect(login.body.data.refreshToken).toBeUndefined();
    expect(login.body.data.csrfToken).toBeTruthy();
    expect(login.body.data.user.role).toBe('admin');

    const setCookie = login.headers['set-cookie'];
    expect(setCookie).toBeTruthy();
    const cookieHeader = Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie);
    expect(cookieHeader).toContain(`${ADMIN_ACCESS_COOKIE}=`);
    expect(cookieHeader.toLowerCase()).toContain('httponly');
    expect(cookieHeader.toLowerCase()).toContain('samesite=none');

    const agent = request.agent(app);
    // Re-login through agent to retain cookies
    const agentLogin = await agent.post('/api/v1/auth/admin/login').send({
      email: 'admin-p2@oneplace.test',
      password,
      deviceId: 'admin-device-2',
      deviceName: 'Admin Web',
      platform: 'admin-web',
    });
    const csrf = agentLogin.body.data.csrfToken as string;

    const getOk = await agent.get('/api/v1/admin/revenue');
    expect(getOk.status).toBe(200);

    const noCsrf = await agent.patch(`/api/v1/admin/users/${adminId.toString()}/status`).send({
      status: 'ACTIVE',
    });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_INVALID');

    const withCsrf = await agent
      .patch(`/api/v1/admin/users/${adminId.toString()}/status`)
      .set(ADMIN_CSRF_HEADER, csrf)
      .send({ status: 'ACTIVE' });
    expect(withCsrf.status).toBe(200);

    const logout = await agent.post('/api/v1/auth/admin/logout').set(ADMIN_CSRF_HEADER, csrf);
    expect(logout.status).toBe(200);

    const afterLogout = await agent.get('/api/v1/admin/revenue');
    expect(afterLogout.status).toBe(401);
  });

  it('rejects non-admin admin-login and keeps mobile Bearer login working', async () => {
    const forbidden = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'buyer-p2@oneplace.test',
      password,
      deviceId: 'buyer-device',
      platform: 'admin-web',
    });
    expect(forbidden.status).toBe(403);

    const mobile = await request(app).post('/api/v1/auth/login').send({
      email: 'buyer-p2@oneplace.test',
      password,
      deviceId: 'mobile-1',
      platform: 'android',
    });
    expect(mobile.status).toBe(200);
    expect(mobile.body.data.accessToken).toBeTruthy();

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${mobile.body.data.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('rejects buyer cookie/session from calling admin routes via Bearer', async () => {
    const mobile = await request(app).post('/api/v1/auth/login').send({
      email: 'buyer-p2@oneplace.test',
      password,
      deviceId: 'mobile-2',
      platform: 'android',
    });
    const denied = await request(app)
      .get('/api/v1/admin/revenue')
      .set('Authorization', `Bearer ${mobile.body.data.accessToken}`);
    expect(denied.status).toBe(403);
  });
});

describe('P2-1 socket connect integration', () => {
  let mongo: MongoMemoryServer;
  let httpServer: ReturnType<typeof createServer>;
  let baseUrl: string;

  const verifiedId = new Types.ObjectId();
  const unverifiedId = new Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    const app = createApp();
    httpServer = createServer(app);
    attachChatRealtime(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => resolve());
    });
    const address = httpServer.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()));
    });
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    await Promise.all([UserModel.deleteMany({}), UserSessionModel.deleteMany({})]);
    const passwordHash = await bcrypt.hash('StrongPass1!', 12);
    await UserModel.create([
      {
        _id: verifiedId,
        fullName: 'Verified',
        email: 'verified-socket@oneplace.test',
        phone: '959911110010',
        passwordHash,
        role: 'buyer',
        status: 'ACTIVE',
        verifiedEmail: true,
        failedLoginAttempts: 0,
        nrcVerification: { status: 'not_submitted' },
        sellerVerification: { status: 'unverified' },
      },
      {
        _id: unverifiedId,
        fullName: 'Unverified',
        email: 'unverified-socket@oneplace.test',
        phone: '959911110011',
        passwordHash,
        role: 'buyer',
        status: 'ACTIVE',
        verifiedEmail: false,
        failedLoginAttempts: 0,
        nrcVerification: { status: 'not_submitted' },
        sellerVerification: { status: 'unverified' },
      },
    ]);
  });

  async function issueToken(userId: Types.ObjectId, email: string): Promise<string> {
    const refreshTokenHash = hashToken(createSecureToken(32));
    const session = await UserSessionModel.create({
      userId,
      deviceId: `dev-${userId.toString()}`,
      deviceName: 'test',
      platform: 'test',
      ipAddress: '127.0.0.1',
      refreshTokenHash,
      expiresAt: new Date(Date.now() + 86400000),
      lastActiveAt: new Date(),
    });
    return jwt.sign(
      { sub: userId.toString(), email, role: 'buyer', sid: session._id.toString() },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m' },
    );
  }

  function connectSocket(token: string): Promise<{ ok: boolean; socket?: Socket }> {
    return new Promise((resolve) => {
      const socket = ioClient(baseUrl, {
        path: '/socket.io',
        transports: ['websocket'],
        auth: { token },
        forceNew: true,
        reconnection: false,
        timeout: 3000,
      });
      socket.on('connect', () => resolve({ ok: true, socket }));
      socket.on('connect_error', () => {
        socket.close();
        resolve({ ok: false });
      });
    });
  }

  it('connects for verified users and rejects unverified users', async () => {
    const verifiedToken = await issueToken(verifiedId, 'verified-socket@oneplace.test');
    const unverifiedToken = await issueToken(unverifiedId, 'unverified-socket@oneplace.test');

    const verified = await connectSocket(verifiedToken);
    expect(verified.ok).toBe(true);
    verified.socket?.close();

    const unverified = await connectSocket(unverifiedToken);
    expect(unverified.ok).toBe(false);
  });

  it('rejects join for non-member conversation', async () => {
    const token = await issueToken(verifiedId, 'verified-socket@oneplace.test');
    const connected = await connectSocket(token);
    expect(connected.ok).toBe(true);
    const socket = connected.socket!;
    const joinResult = await new Promise<{ ok: boolean }>((resolve) => {
      socket.emit(
        'conversation:join',
        { conversationId: new Types.ObjectId().toString() },
        (ack: { ok?: boolean }) => resolve({ ok: Boolean(ack?.ok) }),
      );
    });
    expect(joinResult.ok).toBe(false);
    socket.close();
  });
});
