import 'dotenv/config';
import mongoose from 'mongoose';

const productId = process.argv[2];
if (!productId) {
  console.error('Usage: week3-product-trace.ts <productId>');
  process.exit(1);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const product = await db
    .collection('products')
    .findOne({ _id: new mongoose.Types.ObjectId(productId) });
  const jobs = await db
    .collection('queuejobs')
    .find({
      $or: [
        { 'payload.productId': productId },
        { dedupeKey: new RegExp(productId) },
      ],
    })
    .sort({ createdAt: -1 })
    .toArray();
  const receipts = await db
    .collection('notificationreceipts')
    .find({ productId: new mongoose.Types.ObjectId(productId) })
    .toArray();
  console.log(
    JSON.stringify(
      {
        product: product
          ? {
              id: String(product._id),
              title: product.title,
              category: product.category,
              price: product.price,
              location: product.location,
              status: product.status,
            }
          : null,
        jobs: jobs.map((j) => ({
          type: j.type,
          status: j.status,
          attempts: j.attempts,
          dedupeKey: j.dedupeKey,
          lastError: j.lastError,
          payload: j.payload,
          createdAt: j.createdAt,
          updatedAt: j.updatedAt,
        })),
        receipts,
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
