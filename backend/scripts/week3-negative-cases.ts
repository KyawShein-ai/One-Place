import 'dotenv/config';
import './_require-dangerous-scripts.js';
import { createHash, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const SELLER_ID = '6a6370149242aa83ea3580fc';
const ALERT_ID = '6a76f44e3cf9a8f37ae7b88d';
const BUYER_ID = '6a767f596c3056f3f64b6230';
const API = process.env.API_BASE || 'http://127.0.0.1:5000/api/v1';

async function authToken(db: mongoose.mongo.Db) {
  const seller = await db.collection('users').findOne({
    _id: new mongoose.Types.ObjectId(SELLER_ID),
  });
  if (!seller) throw new Error('seller missing');
  const deviceId = `w3-neg-${randomBytes(6).toString('hex')}`;
  const session = await db.collection('usersessions').insertOne({
    userId: new mongoose.Types.ObjectId(SELLER_ID),
    deviceId,
    deviceName: 'week3-negative',
    platform: 'script',
    ipAddress: '127.0.0.1',
    refreshTokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    lastActiveAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return jwt.sign(
    {
      sub: SELLER_ID,
      email: seller.email,
      role: seller.role || 'seller',
      sid: String(session.insertedId),
    },
    process.env.JWT_ACCESS_SECRET!,
    { expiresIn: '30m', algorithm: 'HS256' },
  );
}

async function createProduct(
  token: string,
  body: Record<string, unknown>,
) {
  const started = Date.now();
  const res = await fetch(`${API}/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as {
    success?: boolean;
    data?: { id: string; title: string };
  };
  return { status: res.status, latencyMs: Date.now() - started, json };
}

async function waitForJob(db: mongoose.mongo.Db, productId: string, ms = 120000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const job = await db.collection('queuejobs').findOne({
      type: 'MATCH_PRODUCT',
      'payload.productId': productId,
    });
    if (job && (job.status === 'completed' || job.status === 'dead')) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return null;
}

async function evidence(db: mongoose.mongo.Db, productId: string) {
  const receiptCount = await db.collection('notificationreceipts').countDocuments({
    productId: new mongoose.Types.ObjectId(productId),
    alertId: new mongoose.Types.ObjectId(ALERT_ID),
  });
  const pushJobs = await db
    .collection('queuejobs')
    .find({
      type: 'SEND_PUSH',
      'payload.productId': productId,
      'payload.alertId': ALERT_ID,
    })
    .toArray();
  return { receiptCount, pushJobs: pushJobs.map((j) => j.status) };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const token = await authToken(db);
  const cases = [
    {
      name: 'N1_wrong_category',
      body: {
        title: 'W3N1 Office Chair',
        description: 'Comfortable office chair for home garden style seating.',
        price: 50000,
        category: 'home-garden',
        condition: 'used',
        images: [
          '/uploads/2026-08/1786185479779_scaled_Screenshot_2026-07-28-22-26-27-427_com.ss.android.ugc.trill.jpg',
        ],
        location: { longitude: 95.06176, latitude: 22.19302 },
        city: 'Monywa',
      },
      expect: 'no_receipt',
    },
    {
      name: 'N2_price_too_high',
      body: {
        title: 'W3N2 iPhone 15 Pro',
        description: 'Apple iPhone 15 Pro 256GB priced above buyer max.',
        price: 5000000,
        category: 'electronics',
        condition: 'like_new',
        images: [
          '/uploads/2026-08/1786185479779_scaled_Screenshot_2026-07-28-22-26-27-427_com.ss.android.ugc.trill.jpg',
        ],
        location: { longitude: 95.06176, latitude: 22.19302 },
        city: 'Monywa',
      },
      expect: 'no_receipt',
    },
    {
      name: 'N3_outside_radius',
      body: {
        title: 'W3N3 iPhone 15 Pro',
        description: 'Apple iPhone 15 Pro far from buyer alert radius.',
        price: 2500000,
        category: 'electronics',
        condition: 'like_new',
        images: [
          '/uploads/2026-08/1786185479779_scaled_Screenshot_2026-07-28-22-26-27-427_com.ss.android.ugc.trill.jpg',
        ],
        // ~200km away from buyer ~22.193/95.062
        location: { longitude: 96.15, latitude: 21.95 },
        city: 'FarAway',
      },
      expect: 'no_receipt',
    },
    {
      name: 'N4_semantic_reject',
      body: {
        title: 'W3N4 HDMI Cable',
        description: 'HDMI cable accessory for TVs, not an iPhone handset.',
        price: 15000,
        category: 'electronics',
        condition: 'new',
        images: [
          '/uploads/2026-08/1786185479779_scaled_Screenshot_2026-07-28-22-26-27-427_com.ss.android.ugc.trill.jpg',
        ],
        location: { longitude: 95.06176, latitude: 22.19302 },
        city: 'Monywa',
      },
      expect: 'no_receipt',
    },
  ];

  const results: unknown[] = [];
  for (const c of cases) {
    const created = await createProduct(token, c.body);
    const productId = created.json.data?.id;
    if (!productId) {
      results.push({ name: c.name, error: created });
      continue;
    }
    const job = await waitForJob(db, productId);
    const ev = await evidence(db, productId);
    results.push({
      name: c.name,
      productId,
      createStatus: created.status,
      createLatencyMs: created.latencyMs,
      jobStatus: job?.status ?? null,
      jobAttempts: job?.attempts ?? null,
      ...ev,
      pass: ev.receiptCount === 0 && ev.pushJobs.length === 0,
    });
  }

  // N5 duplicate: replay MATCH_PRODUCT for known matched product
  const matchedProductId = '6a77070a1c3ba76b318dc630';
  const beforeReceipts = await db.collection('notificationreceipts').countDocuments({
    productId: new mongoose.Types.ObjectId(matchedProductId),
    alertId: new mongoose.Types.ObjectId(ALERT_ID),
  });
  const beforePush = await db.collection('queuejobs').countDocuments({
    type: 'SEND_PUSH',
    'payload.productId': matchedProductId,
    'payload.alertId': ALERT_ID,
  });
  const dedupeKey = `match:product:${matchedProductId}:n5-dup-${Date.now()}`;
  await db.collection('queuejobs').insertOne({
    type: 'MATCH_PRODUCT',
    status: 'pending',
    dedupeKey,
    attempts: 0,
    maxAttempts: 5,
    nextAttemptAt: new Date(),
    payload: { productId: matchedProductId, trigger: 'n5-duplicate' },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await waitForJob(db, matchedProductId, 180000);
  // wait specifically for this dedupe job
  const start = Date.now();
  let dupJob = null;
  while (Date.now() - start < 180000) {
    dupJob = await db.collection('queuejobs').findOne({ dedupeKey });
    if (dupJob && (dupJob.status === 'completed' || dupJob.status === 'dead')) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  const afterReceipts = await db.collection('notificationreceipts').countDocuments({
    productId: new mongoose.Types.ObjectId(matchedProductId),
    alertId: new mongoose.Types.ObjectId(ALERT_ID),
  });
  const afterPush = await db.collection('queuejobs').countDocuments({
    type: 'SEND_PUSH',
    'payload.productId': matchedProductId,
    'payload.alertId': ALERT_ID,
  });
  results.push({
    name: 'N5_duplicate_processing',
    matchedProductId,
    dupJobStatus: dupJob?.status ?? null,
    beforeReceipts,
    afterReceipts,
    beforePush,
    afterPush,
    pass: afterReceipts === beforeReceipts && afterPush === beforePush,
    buyerId: BUYER_ID,
  });

  console.log(JSON.stringify({ results }, null, 2));
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
