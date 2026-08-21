import 'dotenv/config';
import mongoose from 'mongoose';

const ALERT_ID = process.argv[2] || '6a771ad7e634ef5d095d0cb4';
const sinceMs = Number(process.argv[3] || 10 * 60 * 1000);

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const since = new Date(Date.now() - sinceMs);
  const alert = await db
    .collection('buyeralerts')
    .findOne({ _id: new mongoose.Types.ObjectId(ALERT_ID) });
  const receipts = await db
    .collection('notificationreceipts')
    .find({ alertId: new mongoose.Types.ObjectId(ALERT_ID) })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();
  const jobs = await db
    .collection('queuejobs')
    .find({
      createdAt: { $gte: since },
      $or: [
        { 'payload.alertId': ALERT_ID },
        { 'payload.productId': { $exists: true } },
        { type: { $in: ['MATCH_PRODUCT', 'SEND_PUSH'] } },
      ],
    })
    .sort({ createdAt: -1 })
    .limit(30)
    .project({
      type: 1,
      status: 1,
      attempts: 1,
      dedupeKey: 1,
      payload: 1,
      lastError: 1,
      createdAt: 1,
    })
    .toArray();
  const products = await db
    .collection('products')
    .find({ createdAt: { $gte: since } })
    .sort({ createdAt: -1 })
    .limit(10)
    .project({ title: 1, category: 1, price: 1, status: 1, location: 1, createdAt: 1 })
    .toArray();

  console.log(
    JSON.stringify(
      {
        alert: alert
          ? {
              id: String(alert._id),
              name: alert.name,
              category: alert.category,
              maxPrice: alert.maxPrice,
              isActive: alert.isActive,
              notifyEnabled: alert.notifyEnabled,
              matchCount: alert.matchCount,
              maxDistanceMeters: alert.maxDistanceMeters,
              location: alert.location,
            }
          : null,
        receiptCount: receipts.length,
        receipts: receipts.map((r) => ({
          id: String(r._id),
          productId: String(r.productId),
          status: r.status,
          createdAt: r.createdAt,
        })),
        recentProducts: products.map((p) => ({
          id: String(p._id),
          title: p.title,
          category: p.category,
          price: p.price,
          status: p.status,
          location: p.location,
        })),
        recentJobs: jobs.map((j) => ({
          type: j.type,
          status: j.status,
          attempts: j.attempts,
          dedupeKey: j.dedupeKey,
          payload: j.payload,
          lastError: j.lastError,
          createdAt: j.createdAt,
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
