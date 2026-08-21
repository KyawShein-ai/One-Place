import 'dotenv/config';
import mongoose from 'mongoose';

const ALERT_ID = '6a76f44e3cf9a8f37ae7b88d';
const BUYER_ID = '6a767f596c3056f3f64b6230';

async function snapshot() {
  const db = mongoose.connection.db!;
  const products = await db
    .collection('products')
    .find({
      sellerId: new mongoose.Types.ObjectId('6a6370149242aa83ea3580fc'),
      createdAt: { $gte: new Date(Date.now() - 1000 * 60 * 60) },
    })
    .sort({ createdAt: -1 })
    .limit(5)
    .toArray();

  const jobs = await db
    .collection('queuejobs')
    .find({
      createdAt: { $gte: new Date(Date.now() - 1000 * 60 * 60) },
    })
    .sort({ createdAt: -1 })
    .limit(12)
    .project({
      type: 1,
      status: 1,
      dedupeKey: 1,
      payload: 1,
      attempts: 1,
      createdAt: 1,
      lastError: 1,
    })
    .toArray();

  const receipts = await db
    .collection('notificationreceipts')
    .find({
      alertId: new mongoose.Types.ObjectId(ALERT_ID),
    })
    .sort({ createdAt: -1 })
    .limit(5)
    .toArray();

  const alert = await db.collection('buyeralerts').findOne({
    _id: new mongoose.Types.ObjectId(ALERT_ID),
  });

  return {
    alertMatchCount: alert?.matchCount ?? null,
    products: products.map((p) => ({
      id: String(p._id),
      title: p.title,
      category: p.category,
      price: p.price,
      status: p.status,
      location: p.location,
      createdAt: p.createdAt,
    })),
    jobs: jobs.map((j) => ({
      type: j.type,
      status: j.status,
      dedupeKey: j.dedupeKey,
      attempts: j.attempts,
      payload: j.payload,
      lastError: j.lastError,
      createdAt: j.createdAt,
    })),
    receipts: receipts.map((r) => ({
      id: String(r._id),
      userId: String(r.userId),
      productId: String(r.productId),
      status: r.status,
      dedupeKey: r.dedupeKey,
      createdAt: r.createdAt,
    })),
    buyerId: BUYER_ID,
  };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const once = process.argv.includes('--once');
  let last = '';
  for (;;) {
    const data = await snapshot();
    const serialized = JSON.stringify(data, null, 2);
    if (serialized !== last) {
      console.log(`\n=== ${new Date().toISOString()} ===`);
      console.log(serialized);
      last = serialized;
      if (
        data.products.some((p) => /iphone/i.test(String(p.title))) &&
        data.receipts.length > 0 &&
        data.jobs.some((j) => j.type === 'SEND_PUSH' && j.status === 'completed')
      ) {
        console.log('\nMATCH PIPELINE SIGNAL DETECTED');
        if (once) break;
      }
    }
    if (once) break;
    await new Promise((r) => setTimeout(r, 4000));
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
