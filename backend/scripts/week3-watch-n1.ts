import 'dotenv/config';
import mongoose from 'mongoose';

const ALERT_ID = '6a7729ffda17d88dd6903db5';
const SELLER_ID = '6a6370149242aa83ea3580fc';
const since = Date.now();

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  console.log(
    JSON.stringify({
      watchingAlert: ALERT_ID,
      sellerId: SELLER_ID,
      startedAt: new Date(since).toISOString(),
      instruction:
        'On Xiaomi seller app: login as seller → Sell → category Home & Garden/furniture → publish any furniture product near Monywa under 3M.',
    }),
  );

  for (let i = 0; i < 60; i++) {
    const products = await db
      .collection('products')
      .find({
        sellerId: new mongoose.Types.ObjectId(SELLER_ID),
        createdAt: { $gte: new Date(since - 5000) },
      })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();
    const furniture = products.filter((p) =>
      /home-garden|furniture|home/i.test(String(p.category || '')),
    );
    if (furniture.length) {
      const p = furniture[0];
      await new Promise((r) => setTimeout(r, 15000));
      const jobs = await db
        .collection('queuejobs')
        .find({ 'payload.productId': String(p._id) })
        .toArray();
      const receipts = await db
        .collection('notificationreceipts')
        .find({
          alertId: new mongoose.Types.ObjectId(ALERT_ID),
          productId: p._id,
        })
        .toArray();
      const alert = await db
        .collection('buyeralerts')
        .findOne({ _id: new mongoose.Types.ObjectId(ALERT_ID) });
      console.log(
        JSON.stringify(
          {
            found: {
              id: String(p._id),
              title: p.title,
              category: p.category,
              price: p.price,
              createdAt: p.createdAt,
            },
            jobs: jobs.map((j) => ({
              type: j.type,
              status: j.status,
              attempts: j.attempts,
              lastError: j.lastError,
            })),
            receiptsForW3N1: receipts.length,
            alertMatchCount: alert?.matchCount,
          },
          null,
          2,
        ),
      );
      await mongoose.disconnect();
      return;
    }
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log('\nTIMEOUT: no furniture/home-garden product from seller UI');
  await mongoose.disconnect();
  process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
