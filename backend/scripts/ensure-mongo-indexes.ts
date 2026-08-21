import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase, ensureMongoIndexes } from '../src/config/database';
import { logger } from '../src/config/logger';

async function main(): Promise<void> {
  await connectDatabase();
  await ensureMongoIndexes();
  await mongoose.connection.close();
  logger.info('MongoDB index ensure finished');
}

main().catch((error: unknown) => {
  logger.error('MongoDB index ensure script failed', {
    message: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
