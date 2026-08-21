import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { getObjectStorage, resetObjectStorageForTests } from '../src/modules/storage/create-storage';
import { LocalDiskStorage } from '../src/modules/storage/local-disk.storage';
import { UserSessionModel } from '../src/modules/auth/session.model';
import { UserModel } from '../src/modules/users/user.model';

const sellerId = new Types.ObjectId().toString();
const otherId = new Types.ObjectId().toString();
const adminId = new Types.ObjectId().toString();

/** Minimal JPEG with enough bytes for usability checks (>= 512). */
const jpeg = Buffer.concat([
  Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxAQEA8QDw8QDw8PDw8PDw8PDw8PDw8PFREWFhURFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGxAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAoACgMBIgACEQEDEQH/xAAbAAACAwEBAQAAAAAAAAAAAAAEBQIDBgABB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAXAQEBAQEAAAAAAAAAAAAAAAABAgME/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8A1oA//9k=', 'base64'),
  Buffer.alloc(600, 0x00),
]);

let mongo: MongoMemoryServer;
let storageRoot: string;

async function issueToken(userId: string, email: string, role: 'admin' | 'seller') {
  const session = await UserSessionModel.create({
    userId: new Types.ObjectId(userId),
    deviceId: `device-${userId}`,
    deviceName: 'Vitest',
    platform: 'web',
    ipAddress: '127.0.0.1',
    refreshTokenHash: `hash-${userId}-${Date.now()}-${Math.random()}`,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActiveAt: new Date(),
  });
  return jwt.sign(
    { sub: userId, email, role, sid: session._id.toString() },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '1h' },
  );
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  storageRoot = fs.mkdtempSync(path.join(process.cwd(), 'uploads-test-'));
  resetObjectStorageForTests(new LocalDiskStorage(storageRoot));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
  resetObjectStorageForTests();
  fs.rmSync(storageRoot, { recursive: true, force: true });
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  resetObjectStorageForTests(new LocalDiskStorage(storageRoot));
  await UserModel.create([
    {
      _id: new Types.ObjectId(sellerId),
      fullName: 'Seller Storage',
      email: 'seller-storage@test.com',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: new Types.ObjectId(otherId),
      fullName: 'Other Storage',
      email: 'other-storage@test.com',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: new Types.ObjectId(adminId),
      fullName: 'Admin Storage',
      email: 'admin-storage@test.com',
      passwordHash: 'hash',
      role: 'admin',
      status: 'ACTIVE',
      verifiedEmail: true,
    },
  ]);
});

describe('P2-2 upload storage integration', () => {
  it('accepts public upload paths and serves them; private stays blocked on static', async () => {
    const app = createApp();
    const sellerToken = await issueToken(sellerId, 'seller-storage@test.com', 'seller');

    const publicUpload = await request(app)
      .post('/api/v1/upload/image')
      .set('Authorization', `Bearer ${sellerToken}`)
      .attach('image', jpeg, 'product.jpg');
    expect(publicUpload.status).toBe(201);
    expect(publicUpload.body.data.path).toMatch(/^\/uploads\/\d{4}-\d{2}\//);

    const publicGet = await request(app).get(publicUpload.body.data.path);
    expect(publicGet.status).toBe(200);

    const privateUpload = await request(app)
      .post('/api/v1/upload/document')
      .set('Authorization', `Bearer ${sellerToken}`)
      .attach('image', jpeg, 'nrc.jpg');
    expect(privateUpload.status).toBe(201);
    expect(privateUpload.body.data.path).toMatch(new RegExp(`^/uploads/private/${sellerId}/`));

    const staticPrivate = await request(app).get(privateUpload.body.data.path);
    expect(staticPrivate.status).toBe(404);

    const owner = await request(app)
      .get('/api/v1/documents')
      .query({ path: privateUpload.body.data.path })
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(owner.status).toBe(200);

    const otherToken = await issueToken(otherId, 'other-storage@test.com', 'seller');
    const other = await request(app)
      .get('/api/v1/documents')
      .query({ path: privateUpload.body.data.path })
      .set('Authorization', `Bearer ${otherToken}`);
    expect(other.status).toBe(404);

    const adminToken = await issueToken(adminId, 'admin-storage@test.com', 'admin');
    const admin = await request(app)
      .get('/api/v1/documents')
      .query({ path: privateUpload.body.data.path })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(admin.status).toBe(200);

    // Storage backend received both objects.
    const storage = getObjectStorage();
    const publicKey = publicUpload.body.data.path.replace(/^\/uploads\//, '');
    const privateKey = privateUpload.body.data.path.replace(/^\/uploads\//, '');
    expect(await storage.exists(publicKey)).toBe(true);
    expect(await storage.exists(privateKey)).toBe(true);
  });
});
