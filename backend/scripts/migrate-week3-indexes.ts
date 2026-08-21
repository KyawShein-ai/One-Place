import 'dotenv/config';
import mongoose from 'mongoose';

async function main(): Promise<void> {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');
  await mongoose.connect(process.env.MONGO_URI);
  const collection = mongoose.connection.db?.collection('queuejobs');
  if (!collection) throw new Error('Queue collection is unavailable.');

  const indexes = await collection.indexes();
  const legacyTtl = indexes.find(
    (index) => index.name === 'createdAt_1' && index.expireAfterSeconds !== undefined,
  );
  if (legacyTtl) await collection.dropIndex(legacyTtl.name);

  const legacyClaim = indexes.find(
    (index) => index.name === 'status_1_nextAttemptAt_1_type_1',
  );
  if (legacyClaim) await collection.dropIndex(legacyClaim.name);

  await collection.createIndex(
    { status: 1, nextAttemptAt: 1, createdAt: 1 },
    { name: 'status_1_nextAttemptAt_1_createdAt_1' },
  );
  await collection.createIndex(
    { completedAt: 1 },
    {
      name: 'completedAt_1_completed_ttl',
      expireAfterSeconds: 60 * 60 * 24 * 14,
      partialFilterExpression: { status: 'completed' },
    },
  );

  console.log('[W3][INDEX_MIGRATION]', {
    removedLegacyTtl: Boolean(legacyTtl),
    removedLegacyClaim: Boolean(legacyClaim),
    queueIndexes: (await collection.indexes()).map((index) => index.name),
  });
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('INDEX_MIGRATION_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
