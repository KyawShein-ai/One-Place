import 'dotenv/config';
import { createHash } from 'crypto';
import mongoose from 'mongoose';

const ids = {
  phoneProduct: new mongoose.Types.ObjectId('6a7600ceb6f4cd6b67844ff4'),
  chairProduct: new mongoose.Types.ObjectId('6a76cbcf237ab5474a2decde'),
  phoneAlert: new mongoose.Types.ObjectId('6a76bccf144ae283b1ab698d'),
  chairAlert: new mongoose.Types.ObjectId('6a76cc2a237ab5474a2dece1'),
  buyer: new mongoose.Types.ObjectId('6a767f596c3056f3f64b6230'),
};

async function main(): Promise<void> {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection unavailable.');

  const [products, alerts, receipts, jobs, tokens, alertIndexes, productIndexes] =
    await Promise.all([
      db
        .collection('products')
        .find({ _id: { $in: [ids.phoneProduct, ids.chairProduct] } })
        .project({ title: 1, category: 1, price: 1, location: 1, status: 1, createdAt: 1 })
        .toArray(),
      db
        .collection('buyeralerts')
        .find({ _id: { $in: [ids.phoneAlert, ids.chairAlert] } })
        .project({
          name: 1,
          category: 1,
          minPrice: 1,
          maxPrice: 1,
          isActive: 1,
          notifyEnabled: 1,
          matchCount: 1,
          lastMatchedAt: 1,
          createdAt: 1,
        })
        .toArray(),
      db
        .collection('notificationreceipts')
        .find({
          userId: ids.buyer,
          alertId: { $in: [ids.phoneAlert, ids.chairAlert] },
          productId: { $in: [ids.phoneProduct, ids.chairProduct] },
        })
        .project({
          alertId: 1,
          productId: 1,
          status: 1,
          score: 1,
          dedupeKey: 1,
          sentAt: 1,
          createdAt: 1,
        })
        .toArray(),
      db
        .collection('queuejobs')
        .find({
          $or: [
            { 'payload.productId': String(ids.phoneProduct) },
            { 'payload.productId': String(ids.chairProduct) },
          ],
        })
        .project({
          type: 1,
          status: 1,
          attempts: 1,
          maxAttempts: 1,
          dedupeKey: 1,
          completedAt: 1,
          lastError: 1,
          createdAt: 1,
        })
        .sort({ createdAt: -1 })
        .limit(10)
        .toArray(),
      db
        .collection('devicetokens')
        .find({ userId: ids.buyer, isActive: true })
        .project({ token: 1, platform: 1, lastSeenAt: 1, deviceId: 1 })
        .toArray(),
      db.collection('buyeralerts').indexes(),
      db.collection('products').indexes(),
    ]);

  console.log(
    JSON.stringify(
      {
        runtime: {
          aiBaseUrl: process.env.AI_BASE_URL,
          aiModel: process.env.AI_MODEL,
          aiThreshold: Number(process.env.AI_MATCH_THRESHOLD),
          fcmEnabled: process.env.FCM_ENABLED,
        },
        products,
        alerts,
        receipts,
        jobs,
        activeBuyerTokens: tokens.map(({ token, deviceId, ...tokenData }) => ({
          ...tokenData,
          tokenFingerprint: createHash('sha256').update(String(token)).digest('hex').slice(0, 12),
          deviceIdPresent: Boolean(deviceId),
        })),
        indexes: {
          buyerAlert2dsphere: alertIndexes.some(
            (index) => JSON.stringify(index.key) === JSON.stringify({ location: '2dsphere' }),
          ),
          product2dsphere: productIndexes.some(
            (index) => JSON.stringify(index.key) === JSON.stringify({ location: '2dsphere' }),
          ),
        },
      },
      null,
      2,
    ),
  );
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('VERIFY_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
