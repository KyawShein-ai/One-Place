import 'dotenv/config';
import mongoose from 'mongoose';
import { QueueRepository, matchProductDedupeKey } from '../src/modules/queue/queue.repository';

async function main(): Promise<void> {
  const productId = process.argv[2];
  const trigger = process.argv[3] ?? `manual:${Date.now()}`;
  if (!productId || !/^[a-f\d]{24}$/i.test(productId)) {
    throw new Error('Usage: tsx scripts/replay-product-match.ts <productId> [trigger]');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');

  await mongoose.connect(process.env.MONGO_URI);
  const repository = new QueueRepository();
  const job = await repository.enqueueOrRequeue({
    type: 'MATCH_PRODUCT',
    payload: { productId, trigger },
    dedupeKey: `${matchProductDedupeKey(productId)}:${trigger}`,
  });

  console.log('[W3][QUEUE][REPLAY]', {
    jobId: String(job?._id),
    productId,
    type: job?.type,
    status: job?.status,
    dedupeKey: job?.dedupeKey,
    createdAt: job?.createdAt,
  });
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('REPLAY_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
