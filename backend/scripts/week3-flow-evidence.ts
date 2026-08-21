import 'dotenv/config';
import { createHash } from 'crypto';
import mongoose from 'mongoose';

const PRODUCT_ID = '6a77070a1c3ba76b318dc630';
const ALERT_ID = '6a76f44e3cf9a8f37ae7b88d';
const BUYER_ID = '6a767f596c3056f3f64b6230';

function fp(token: unknown): string {
  return createHash('sha256')
    .update(String(token || ''))
    .digest('hex')
    .slice(0, 12);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;

  const product = await db.collection('products').findOne({
    _id: new mongoose.Types.ObjectId(PRODUCT_ID),
  });
  const alert = await db.collection('buyeralerts').findOne({
    _id: new mongoose.Types.ObjectId(ALERT_ID),
  });
  const jobs = await db
    .collection('queuejobs')
    .find({
      $or: [
        { 'payload.productId': PRODUCT_ID },
        { dedupeKey: new RegExp(PRODUCT_ID) },
      ],
    })
    .sort({ createdAt: 1 })
    .toArray();
  const receipt = await db.collection('notificationreceipts').findOne({
    productId: new mongoose.Types.ObjectId(PRODUCT_ID),
    alertId: new mongoose.Types.ObjectId(ALERT_ID),
  });
  const tokens = await db
    .collection('devicetokens')
    .find({
      userId: new mongoose.Types.ObjectId(BUYER_ID),
      isActive: true,
    })
    .toArray();
  const cache = await db
    .collection('aimatchcaches')
    .find({
      $or: [
        { productId: new mongoose.Types.ObjectId(PRODUCT_ID) },
        { alertId: new mongoose.Types.ObjectId(ALERT_ID) },
      ],
    })
    .limit(5)
    .toArray();

  // Try common cache collection names
  const cacheCollections = await db.listCollections().toArray();
  const cacheNames = cacheCollections
    .map((c) => c.name)
    .filter((n) => /ai|cache|match/i.test(n));

  let aiCaches: unknown[] = [];
  for (const name of cacheNames) {
    const rows = await db
      .collection(name)
      .find({
        $or: [
          { productId: new mongoose.Types.ObjectId(PRODUCT_ID) },
          { alertId: new mongoose.Types.ObjectId(ALERT_ID) },
          { 'key': new RegExp(PRODUCT_ID) },
        ],
      })
      .limit(5)
      .toArray();
    if (rows.length) {
      aiCaches.push({ collection: name, rows });
    }
  }

  console.log(
    JSON.stringify(
      {
        product: product
          ? {
              id: String(product._id),
              title: product.title,
              category: product.category,
              price: product.price,
              status: product.status,
              location: product.location,
              sellerId: String(product.sellerId),
              createdAt: product.createdAt,
            }
          : null,
        alert: alert
          ? {
              id: String(alert._id),
              matchCount: alert.matchCount,
              isActive: alert.isActive,
              notifyEnabled: alert.notifyEnabled,
              query: alert.query,
              category: alert.category,
              maxPrice: alert.maxPrice,
              location: alert.location,
              maxDistanceMeters: alert.maxDistanceMeters,
            }
          : null,
        jobs: jobs.map((j) => ({
          type: j.type,
          status: j.status,
          dedupeKey: j.dedupeKey,
          attempts: j.attempts,
          payload: j.payload,
          result: j.result,
          lastError: j.lastError,
          createdAt: j.createdAt,
          updatedAt: j.updatedAt,
        })),
        receipt: receipt
          ? {
              id: String(receipt._id),
              userId: String(receipt.userId),
              alertId: String(receipt.alertId),
              productId: String(receipt.productId),
              status: receipt.status,
              dedupeKey: receipt.dedupeKey,
              score: receipt.score,
              deliveredTokenFingerprints: receipt.deliveredTokenFingerprints,
              createdAt: receipt.createdAt,
              updatedAt: receipt.updatedAt,
            }
          : null,
        activeBuyerTokens: tokens.map((t) => ({
          fp: fp(t.token),
          platform: t.platform,
          deviceId: t.deviceId,
          updatedAt: t.updatedAt,
        })),
        cacheNames,
        aiCaches,
        legacyCacheProbe: cache,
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
