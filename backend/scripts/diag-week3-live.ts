import 'dotenv/config';
import { createHash } from 'crypto';
import mongoose from 'mongoose';

function tokenFingerprint(token: unknown): string {
  return createHash('sha256').update(String(token ?? '')).digest('hex').slice(0, 12);
}

async function main(): Promise<void> {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) throw new Error('MONGO_URI is not configured.');

  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection is unavailable.');

  const names = (await db.listCollections().toArray()).map((item) => item.name);
  const relevant = names.filter((name) =>
    /product|alert|queue|notification|device|aimatch/i.test(name),
  );
  console.log('COLLECTIONS', relevant);
  console.log('SAFE_RUNTIME', {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    aiBaseUrl: process.env.AI_BASE_URL,
    aiModel: process.env.AI_MODEL,
    aiKeyConfigured: Boolean(process.env.AI_API_KEY),
    aiThreshold: process.env.AI_MATCH_THRESHOLD,
    aiTimeoutMs: process.env.AI_TIMEOUT_MS,
    fcmEnabled: process.env.FCM_ENABLED,
    queuePollIntervalMs: process.env.QUEUE_POLL_INTERVAL_MS,
  });

  const alerts = await db
    .collection('buyeralerts')
    .find({})
    .project({
      name: 1,
      query: 1,
      queryNormalized: 1,
      category: 1,
      minPrice: 1,
      maxPrice: 1,
      location: 1,
      maxDistanceMeters: 1,
      isActive: 1,
      notifyEnabled: 1,
      matchCount: 1,
      lastMatchedAt: 1,
      userId: 1,
      createdAt: 1,
    })
    .toArray();

  const products = await db
    .collection('products')
    .find({})
    .project({
      title: 1,
      description: 1,
      category: 1,
      price: 1,
      location: 1,
      status: 1,
      sellerId: 1,
      createdAt: 1,
    })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();

  const jobs = await db
    .collection('queuejobs')
    .find({})
    .project({
      type: 1,
      status: 1,
      payload: 1,
      dedupeKey: 1,
      attempts: 1,
      maxAttempts: 1,
      nextAttemptAt: 1,
      lockedAt: 1,
      lockedBy: 1,
      lastError: 1,
      completedAt: 1,
      createdAt: 1,
    })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const receipts = await db
    .collection('notificationreceipts')
    .find({})
    .project({
      userId: 1,
      alertId: 1,
      productId: 1,
      dedupeKey: 1,
      status: 1,
      score: 1,
      createdAt: 1,
      sentAt: 1,
    })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const tokens = await db
    .collection('devicetokens')
    .find({})
    .project({
      userId: 1,
      token: 1,
      platform: 1,
      isActive: 1,
      deviceId: 1,
      createdAt: 1,
      updatedAt: 1,
      lastSeenAt: 1,
    })
    .toArray();

  const safeTokens = tokens.map(({ token, deviceId, ...rest }) => ({
    ...rest,
    tokenFingerprint: tokenFingerprint(token),
    deviceIdPresent: Boolean(deviceId),
  }));

  console.log('ALERTS', JSON.stringify(alerts, null, 2));
  console.log('PRODUCTS', JSON.stringify(products, null, 2));
  console.log('JOBS', JSON.stringify(jobs, null, 2));
  console.log('RECEIPTS', JSON.stringify(receipts, null, 2));
  console.log('TOKENS', JSON.stringify(safeTokens, null, 2));

  for (const collectionName of [
    'buyeralerts',
    'products',
    'queuejobs',
    'notificationreceipts',
    'devicetokens',
    'aimatchcaches',
  ]) {
    if (!names.includes(collectionName)) continue;
    console.log(
      `INDEXES ${collectionName}`,
      JSON.stringify(await db.collection(collectionName).indexes(), null, 2),
    );
  }

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('DIAG_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
