import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { getUploadsRoot } from '../src/common/utils/uploads-path';
import { UserSessionModel } from '../src/modules/auth/session.model';
import { UserModel } from '../src/modules/users/user.model';

const sellerId = new Types.ObjectId().toString();
const otherId = new Types.ObjectId().toString();
const adminId = new Types.ObjectId().toString();
const jpeg = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxAQEA8QDw8QDw8PDw8PDw8PDw8PDw8PFREWFhURFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGxAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAoACgMBIgACEQEDEQH/xAAbAAACAwEBAQAAAAAAAAAAAAAEBQIDBgABB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAXAQEBAQEAAAAAAAAAAAAAAAABAgME/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8A1oA//9k=',
  'base64',
);

let mongo: MongoMemoryServer;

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
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  await UserModel.create([
    {
      _id: new Types.ObjectId(sellerId),
      fullName: 'Seller Docs',
      email: 'seller-docs@test.com',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: new Types.ObjectId(otherId),
      fullName: 'Other Seller',
      email: 'other-docs@test.com',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: new Types.ObjectId(adminId),
      fullName: 'Admin',
      email: 'admin-docs@test.com',
      passwordHash: 'hash',
      role: 'admin',
      status: 'ACTIVE',
      verifiedEmail: true,
    },
  ]);
});

describe('Week 5 private verification documents', () => {
  it('blocks public static access and allows owner/admin only', async () => {
    const uploadsRoot = getUploadsRoot(path.join(__dirname, '..', 'src'));
    const relative = path.join('private', sellerId, 'nrc.jpg');
    const absolute = path.join(uploadsRoot, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, jpeg);

    const app = createApp();
    const privateUrl = `/uploads/private/${sellerId}/nrc.jpg`;
    const publicBlocked = await request(app).get(privateUrl);
    expect(publicBlocked.status).toBe(404);

    const sellerToken = await issueToken(sellerId, 'seller-docs@test.com', 'seller');
    const otherToken = await issueToken(otherId, 'other-docs@test.com', 'seller');
    const adminToken = await issueToken(adminId, 'admin-docs@test.com', 'admin');

    const unauth = await request(app).get('/api/v1/documents').query({ path: privateUrl });
    expect(unauth.status).toBe(401);

    const owner = await request(app)
      .get('/api/v1/documents')
      .query({ path: privateUrl })
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(owner.status).toBe(200);
    expect(owner.headers['content-type']).toMatch(/image/);

    const other = await request(app)
      .get('/api/v1/documents')
      .query({ path: privateUrl })
      .set('Authorization', `Bearer ${otherToken}`);
    expect(other.status).toBe(404);

    const admin = await request(app)
      .get('/api/v1/documents')
      .query({ path: privateUrl })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(admin.status).toBe(200);

    const traversal = await request(app)
      .get('/api/v1/documents')
      .query({ path: `/uploads/private/${sellerId}/../nrc.jpg` })
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(traversal.status).toBeGreaterThanOrEqual(400);
  });
});
