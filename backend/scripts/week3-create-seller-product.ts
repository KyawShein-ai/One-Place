import 'dotenv/config';
import './_require-dangerous-scripts.js';
import { createHash, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const SELLER_ID = '6a6370149242aa83ea3580fc';
const API = process.env.API_BASE || 'http://127.0.0.1:5000/api/v1';

async function main() {
  const title = process.argv[2] || `W3E iPhone 15 Pro ${Date.now()}`;
  const category = process.argv[3] || 'electronics';
  const price = Number(process.argv[4] || 2750000);
  const lng = Number(process.argv[5] || 95.06176);
  const lat = Number(process.argv[6] || 22.19302);

  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const seller = await db.collection('users').findOne({
    _id: new mongoose.Types.ObjectId(SELLER_ID),
  });
  if (!seller) throw new Error('Seller not found');

  const deviceId = `w3-script-${randomBytes(6).toString('hex')}`;
  const refreshTokenHash = createHash('sha256')
    .update(randomBytes(32))
    .digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
  const session = await db.collection('usersessions').insertOne({
    userId: new mongoose.Types.ObjectId(SELLER_ID),
    deviceId,
    deviceName: 'week3-script',
    platform: 'script',
    ipAddress: '127.0.0.1',
    refreshTokenHash,
    expiresAt,
    lastActiveAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const token = jwt.sign(
    {
      sub: SELLER_ID,
      email: seller.email,
      role: seller.role || 'seller',
      sid: String(session.insertedId),
    },
    process.env.JWT_ACCESS_SECRET!,
    { expiresIn: '30m', algorithm: 'HS256' },
  );

  const body = {
    title,
    description:
      process.argv[7] ||
      'Apple iPhone 15 Pro 256GB natural titanium for Week 3 acceptance retest.',
    price,
    category,
    condition: 'like_new',
    images: [
      '/uploads/2026-08/1786185479779_scaled_Screenshot_2026-07-28-22-26-27-427_com.ss.android.ugc.trill.jpg',
    ],
    location: { longitude: lng, latitude: lat },
    city: 'Monywa',
  };

  const res = await fetch(`${API}/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  console.log(JSON.stringify({ status: res.status, body: json }, null, 2));
  await mongoose.disconnect();
  if (!res.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
