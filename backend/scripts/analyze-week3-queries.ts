import 'dotenv/config';
import mongoose from 'mongoose';

type ExplainNode = Record<string, unknown>;

function summarizeExplain(explain: ExplainNode) {
  const stages = new Set<string>();
  const indexes = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const node = value as ExplainNode;
    if (typeof node.stage === 'string') stages.add(node.stage);
    if (typeof node.indexName === 'string') indexes.add(node.indexName);
    Object.values(node).forEach(visit);
  };
  visit(explain);
  const stats = (explain.executionStats ?? {}) as ExplainNode;
  return {
    stages: [...stages],
    indexes: [...indexes],
    returned: stats.nReturned,
    docsExamined: stats.totalDocsExamined,
    keysExamined: stats.totalKeysExamined,
    executionTimeMillis: stats.executionTimeMillis,
  };
}

async function main(): Promise<void> {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection unavailable.');

  const queueExplain = await db
    .collection('queuejobs')
    .find({ status: 'pending', nextAttemptAt: { $lte: new Date() } })
    .sort({ nextAttemptAt: 1, createdAt: 1 })
    .limit(10)
    .explain('executionStats');

  const activeAlertExplain = await db
    .collection('buyeralerts')
    .find({ isActive: true, notifyEnabled: true, category: 'electronics' })
    .limit(100)
    .explain('executionStats');

  const nearbyExplain = await db
    .collection('products')
    .aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [95.0617, 22.193] },
          distanceField: 'distanceMeters',
          maxDistance: 50_000,
          spherical: true,
          query: { status: 'active' },
        },
      },
      { $limit: 20 },
    ])
    .explain('executionStats');

  console.log('[W3][QUERY_ANALYSIS]', {
    queueClaim: summarizeExplain(queueExplain as ExplainNode),
    activeCategoryAlerts: summarizeExplain(activeAlertExplain as ExplainNode),
    nearbyProducts: summarizeExplain(nearbyExplain as ExplainNode),
  });
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('QUERY_ANALYSIS_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
