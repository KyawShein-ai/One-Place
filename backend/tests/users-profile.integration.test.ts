import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { AppError } from '../src/common/errors/app-error';
import { ProductModel } from '../src/modules/products/product.model';
import { UserModel } from '../src/modules/users/user.model';

const { authState } = vi.hoisted(() => ({
  authState: { userId: '' },
}));

const actorId = new Types.ObjectId();
const otherUserId = new Types.ObjectId();
const inactiveId = new Types.ObjectId();
const unverifiedId = new Types.ObjectId();

const ORIGINAL_PASSWORD_HASH = 'original-password-hash-do-not-change';
const OTHER_PHONE = '959777000002';
const ACTOR_PHONE = '959777000001';
const AVATAR_URL = 'https://cdn.example.com/avatars/actor.png';

vi.mock('../src/common/middlewares/auth', async () => {
  const actual = await vi.importActual<typeof import('../src/common/middlewares/auth')>(
    '../src/common/middlewares/auth',
  );

  type Middleware = (
    req: { user?: Record<string, string> },
    _res: unknown,
    next: (error?: unknown) => void,
  ) => void;

  const authenticate: Middleware = (req, _res, next) => {
    if (!authState.userId) {
      next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
      return;
    }
    req.user = {
      sub: authState.userId,
      email: 'actor@oneplace.test',
      role: 'seller',
      sid: '64a0000000000000000000aa',
    };
    next();
  };

  return {
    ...actual,
    authenticate,
  };
});

let mongo: MongoMemoryServer;
const app = createApp();

function asActor() {
  authState.userId = String(actorId);
}

function asUnauthenticated() {
  authState.userId = '';
}

async function seedUsers() {
  await UserModel.create([
    {
      _id: actorId,
      fullName: 'Actor User',
      email: 'actor@oneplace.test',
      passwordHash: ORIGINAL_PASSWORD_HASH,
      role: 'seller',
      status: 'ACTIVE',
      verifiedEmail: true,
      nrcVerification: {
        status: 'verified',
        rawText: 'SECRET_OCR_TEXT',
        nrcNumber: '12/ABC(N)123456',
        extractedNrcId: 'secret-nrc-id',
        nrcImagePath: `/uploads/private/${actorId.toString()}/nrc.jpg`,
      },
      sellerVerification: {
        status: 'verified',
        faceImagePath: `/uploads/private/${actorId.toString()}/face.jpg`,
        location: { type: 'Point', coordinates: [96.15, 16.78] },
      },
    },
    {
      _id: otherUserId,
      fullName: 'Other User',
      email: 'other@oneplace.test',
      phone: OTHER_PHONE,
      passwordHash: 'other-hash',
      role: 'buyer',
      status: 'ACTIVE',
      verifiedEmail: true,
    },
    {
      _id: inactiveId,
      fullName: 'Inactive User',
      email: 'inactive-profile@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      status: 'INACTIVE',
      verifiedEmail: true,
    },
    {
      _id: unverifiedId,
      fullName: 'Unverified User',
      email: 'unverified-profile@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      status: 'ACTIVE',
      verifiedEmail: false,
    },
  ]);
}

async function seedListing() {
  return ProductModel.create({
    title: 'Actor Listing',
    description: 'A listing owned by the profile actor',
    price: 50_000,
    category: 'electronics',
    condition: 'used',
    images: [],
    sellerId: actorId,
    tags: [],
    quantity: 1,
    soldQuantity: 0,
    status: 'active',
  });
}

function patchProfile(body: Record<string, unknown>) {
  return request(app).patch('/api/v1/users/profile').send(body);
}

function assertPrivateFieldsAbsent(data: Record<string, unknown>) {
  expect(data).not.toHaveProperty('passwordHash');
  expect(data).not.toHaveProperty('failedLoginAttempts');
  expect(data).not.toHaveProperty('lockedUntil');
  expect(JSON.stringify(data)).not.toContain('SECRET_OCR_TEXT');
  expect(JSON.stringify(data)).not.toContain('secret-nrc-id');
  expect(JSON.stringify(data)).not.toContain('/uploads/private/');
  expect(JSON.stringify(data)).not.toContain('12/ABC(N)123456');

  const nrc = data.nrcVerification as Record<string, unknown> | undefined;
  const seller = data.sellerVerification as Record<string, unknown> | undefined;
  expect(nrc).toEqual({ status: expect.any(String) });
  expect(seller).toEqual({ status: expect.any(String) });
  expect(nrc).not.toHaveProperty('rawText');
  expect(nrc).not.toHaveProperty('nrcNumber');
  expect(nrc).not.toHaveProperty('extractedNrcId');
  expect(nrc).not.toHaveProperty('nrcImagePath');
  expect(seller).not.toHaveProperty('faceImagePath');
  expect(seller).not.toHaveProperty('location');
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await UserModel.syncIndexes();
  await ProductModel.syncIndexes();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  asActor();
  await Promise.all([UserModel.deleteMany({}), ProductModel.deleteMany({})]);
  await seedUsers();
});

describe('PATCH /api/v1/users/profile', () => {
  it('authenticated PATCH updates fullName', async () => {
    const response = await patchProfile({ fullName: 'Updated Actor' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.id).toBe(String(actorId));
    expect(response.body.data.fullName).toBe('Updated Actor');

    const stored = await UserModel.findById(actorId).lean().exec();
    expect(stored?.fullName).toBe('Updated Actor');
  });

  it('authenticated PATCH updates phone', async () => {
    const response = await patchProfile({ phone: ACTOR_PHONE });

    expect(response.status).toBe(200);
    expect(response.body.data.phone).toBe(ACTOR_PHONE);

    const stored = await UserModel.findById(actorId).lean().exec();
    expect(stored?.phone).toBe(ACTOR_PHONE);
  });

  it('authenticated PATCH updates profileImageUrl', async () => {
    const response = await patchProfile({ profileImageUrl: AVATAR_URL });

    expect(response.status).toBe(200);
    expect(response.body.data.profileImageUrl).toBe(AVATAR_URL);

    const stored = await UserModel.findById(actorId).lean().exec();
    expect(stored?.profileImageUrl).toBe(AVATAR_URL);
  });

  it('updates multiple allowed fields together', async () => {
    const response = await patchProfile({
      fullName: 'Actor Combined',
      phone: ACTOR_PHONE,
      profileImageUrl: AVATAR_URL,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.fullName).toBe('Actor Combined');
    expect(response.body.data.phone).toBe(ACTOR_PHONE);
    expect(response.body.data.profileImageUrl).toBe(AVATAR_URL);
  });

  it('unauthenticated request returns 401', async () => {
    asUnauthenticated();
    const response = await patchProfile({ fullName: 'Nope' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('inactive account returns 403 ACCOUNT_UNAVAILABLE', async () => {
    authState.userId = String(inactiveId);
    const response = await patchProfile({ fullName: 'Inactive Name' });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_UNAVAILABLE');
  });

  it('unverified email returns 403 EMAIL_NOT_VERIFIED', async () => {
    authState.userId = String(unverifiedId);
    const response = await patchProfile({ fullName: 'Unverified Name' });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('empty body returns 400', async () => {
    const response = await patchProfile({});
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it.each(['role', '_id', 'userId', 'passwordHash', 'verifiedEmail', 'status'])(
    'unknown key %s returns 400',
    async (key) => {
      const response = await patchProfile({
        fullName: 'Still Actor',
        [key]: key === 'verifiedEmail' ? true : 'injected',
      });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    },
  );

  it('client-supplied userId cannot redirect update to another account', async () => {
    const response = await patchProfile({
      userId: String(otherUserId),
      fullName: 'Attacker Name',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');

    const actor = await UserModel.findById(actorId).lean().exec();
    const other = await UserModel.findById(otherUserId).lean().exec();
    expect(actor?.fullName).toBe('Actor User');
    expect(other?.fullName).toBe('Other User');
  });

  it('does not change User._id, role, verifiedEmail, or passwordHash', async () => {
    const response = await patchProfile({ fullName: 'Safe Rename' });
    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(String(actorId));

    const stored = await UserModel.findById(actorId).lean().exec();
    expect(String(stored?._id)).toBe(String(actorId));
    expect(stored?.role).toBe('seller');
    expect(stored?.verifiedEmail).toBe(true);
    expect(stored?.passwordHash).toBe(ORIGINAL_PASSWORD_HASH);
    expect(stored?.status).toBe('ACTIVE');
  });

  it('does not change Product.sellerId', async () => {
    const listing = await seedListing();
    const sellerIdBefore = String(listing.sellerId);

    const response = await patchProfile({ fullName: 'Seller Display Name' });
    expect(response.status).toBe(200);

    const reloaded = await ProductModel.findById(listing._id).lean().exec();
    expect(String(reloaded?.sellerId)).toBe(sellerIdBefore);
    expect(String(reloaded?.sellerId)).toBe(String(actorId));
  });

  it('duplicate phone returns 409 PHONE_ALREADY_IN_USE and not REGISTRATION_FAILED', async () => {
    const response = await patchProfile({ phone: OTHER_PHONE });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PHONE_ALREADY_IN_USE');
    expect(response.body.error.code).not.toBe('REGISTRATION_FAILED');
    expect(response.body.error.message).toBe('This phone number is already in use.');

    const stored = await UserModel.findById(actorId).lean().exec();
    expect(stored?.phone).toBeUndefined();
  });

  it('GET /users/profile works after PATCH and keeps verification statuses', async () => {
    const patch = await patchProfile({ fullName: 'After Patch' });
    expect(patch.status).toBe(200);

    const response = await request(app).get('/api/v1/users/profile');
    expect(response.status).toBe(200);
    expect(response.body.data.fullName).toBe('After Patch');
    expect(response.body.data.nrcVerification).toEqual({ status: 'verified' });
    expect(response.body.data.sellerVerification).toEqual({ status: 'verified' });
    assertPrivateFieldsAbsent(response.body.data);
  });

  it('PATCH response does not contain passwordHash or private NRC/seller fields', async () => {
    const response = await patchProfile({ fullName: 'Privacy Check' });
    expect(response.status).toBe(200);
    expect(response.body.data.nrcVerification).toEqual({ status: 'verified' });
    expect(response.body.data.sellerVerification).toEqual({ status: 'verified' });
    assertPrivateFieldsAbsent(response.body.data);
  });
});
