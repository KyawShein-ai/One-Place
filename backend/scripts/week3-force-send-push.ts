import 'dotenv/config';
import './_require-dangerous-scripts.js';
import mongoose from 'mongoose';

const BUYER_ID = '6a767f596c3056f3f64b6230';
const ALERT_ID = '6a76f44e3cf9a8f37ae7b88d';
const productId = process.argv[2];
const title = process.argv[3] || 'New match for your alert';
const body = process.argv[4] || 'Forced push for navigation test';
const score = Number(process.argv[5] || 0.9);

if (!productId) {
  console.error('Usage: week3-force-send-push.ts <productId> [title] [body] [score]');
  process.exit(1);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const dedupeKey = `push:alert:${ALERT_ID}:product:${productId}:navtest:${Date.now()}`;
  const jobDedupe = `job:${dedupeKey}`;

  await db.collection('notificationreceipts').updateOne(
    { dedupeKey },
    {
      $setOnInsert: {
        userId: new mongoose.Types.ObjectId(BUYER_ID),
        alertId: new mongoose.Types.ObjectId(ALERT_ID),
        productId: new mongoose.Types.ObjectId(productId),
        dedupeKey,
        status: 'queued',
        score,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );

  const job = await db.collection('queuejobs').insertOne({
    type: 'SEND_PUSH',
    status: 'pending',
    dedupeKey: jobDedupe,
    attempts: 0,
    maxAttempts: 10,
    nextAttemptAt: new Date(),
    payload: {
      userId: BUYER_ID,
      alertId: ALERT_ID,
      productId,
      title,
      body,
      score,
      dedupeKey,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  console.log(JSON.stringify({ receiptDedupe: dedupeKey, jobId: String(job.insertedId) }, null, 2));
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
