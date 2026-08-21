import 'dotenv/config';
import { createHash } from 'crypto';
import mongoose from 'mongoose';

function fp(token: unknown): string {
  return createHash('sha256')
    .update(String(token || ''))
    .digest('hex')
    .slice(0, 12);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const buyerId = new mongoose.Types.ObjectId('6a767f596c3056f3f64b6230');
  const sellerId = new mongoose.Types.ObjectId('6a6370149242aa83ea3580fc');

  const alert = await db.collection('buyeralerts').findOne({
    name: /W3A_iPhone_15_Pro_1501/i,
  });

  const tokens = await db
    .collection('devicetokens')
    .find({ userId: { $in: [buyerId, sellerId] } })
    .toArray();

  const allRecentTokens = await db
    .collection('devicetokens')
    .find({})
    .sort({ updatedAt: -1 })
    .limit(12)
    .project({
      userId: 1,
      platform: 1,
      isActive: 1,
      deviceId: 1,
      updatedAt: 1,
      lastSeenAt: 1,
      token: 1,
    })
    .toArray();

  const jobs = await db
    .collection('queuejobs')
    .find({ type: { $in: ['MATCH_PRODUCT', 'SEND_PUSH', 'MATCH_ALERT'] } })
    .sort({ createdAt: -1 })
    .limit(20)
    .project({
      type: 1,
      status: 1,
      dedupeKey: 1,
      payload: 1,
      attempts: 1,
      createdAt: 1,
      updatedAt: 1,
      lastError: 1,
      error: 1,
    })
    .toArray();

  const receipts = await db
    .collection('notificationreceipts')
    .find({})
    .sort({ createdAt: -1 })
    .limit(10)
    .project({
      userId: 1,
      alertId: 1,
      productId: 1,
      status: 1,
      dedupeKey: 1,
      createdAt: 1,
    })
    .toArray();

  const products = await db
    .collection('products')
    .find({})
    .sort({ createdAt: -1 })
    .limit(8)
    .project({
      title: 1,
      category: 1,
      price: 1,
      status: 1,
      location: 1,
      sellerId: 1,
      createdAt: 1,
    })
    .toArray();

  console.log(
    JSON.stringify(
      {
        alert: alert
          ? {
              id: String(alert._id),
              userId: String(alert.userId),
              name: alert.name,
              query: alert.query,
              queryNormalized: alert.queryNormalized,
              category: alert.category,
              minPrice: alert.minPrice,
              maxPrice: alert.maxPrice,
              location: alert.location,
              maxDistanceMeters: alert.maxDistanceMeters,
              isActive: alert.isActive,
              notifyEnabled: alert.notifyEnabled,
              matchCount: alert.matchCount,
            }
          : null,
        buyerSellerTokens: tokens.map((t) => ({
          userId: String(t.userId),
          platform: t.platform,
          isActive: t.isActive,
          deviceId: t.deviceId,
          updatedAt: t.updatedAt,
          fp: fp(t.token),
        })),
        allRecentTokens: allRecentTokens.map((t) => ({
          userId: String(t.userId),
          platform: t.platform,
          isActive: t.isActive,
          deviceId: t.deviceId,
          updatedAt: t.updatedAt,
          fp: fp(t.token),
        })),
        recentProducts: products.map((p) => ({
          id: String(p._id),
          title: p.title,
          category: p.category,
          price: p.price,
          status: p.status,
          sellerId: String(p.sellerId),
          location: p.location,
          createdAt: p.createdAt,
        })),
        jobs: jobs.map((j) => ({
          type: j.type,
          status: j.status,
          dedupeKey: j.dedupeKey,
          attempts: j.attempts,
          error: j.lastError || j.error,
          payload: j.payload,
          createdAt: j.createdAt,
        })),
        receipts: receipts.map((r) => ({
          id: String(r._id),
          userId: String(r.userId),
          alertId: String(r.alertId),
          productId: String(r.productId),
          status: r.status,
          dedupeKey: r.dedupeKey,
          createdAt: r.createdAt,
        })),
      },
      null,
      2,
    ),
  );

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
