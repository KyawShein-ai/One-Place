import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';
import { EXPECTED_MONGOOSE_MODELS, registerMongooseModels } from './mongoose-models';

mongoose.set('strictQuery', true);

export async function connectDatabase(): Promise<void> {
  mongoose.set('autoIndex', env.NODE_ENV !== 'production');
  await mongoose.connect(env.MONGO_URI, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 20000,
    family: 4,
  });
}

export function shouldEnsureMongoIndexesOnStartup(nodeEnv: string): boolean {
  return nodeEnv === 'production';
}

/**
 * Create schema-defined indexes that are missing.
 * Does not call syncIndexes() and does not drop extra indexes.
 * Required in production where autoIndex is disabled.
 */
export async function ensureMongoIndexes(): Promise<void> {
  registerMongooseModels();
  const registered = mongoose.modelNames();
  const missingModels = EXPECTED_MONGOOSE_MODELS.filter((name) => !registered.includes(name));
  if (missingModels.length > 0) {
    const message = `MongoDB index ensure failed: models not registered: ${missingModels.join(', ')}`;
    logger.error(message);
    throw new Error(message);
  }

  const createdOn: string[] = [];
  const alreadyPresent: string[] = [];
  let extrasLeftInPlace = 0;

  for (const name of [...registered].sort()) {
    const model = mongoose.model(name);
    try {
      const { toCreate, toDrop } = await model.diffIndexes({ indexOptionsToCreate: true });
      if (toDrop.length > 0) {
        extrasLeftInPlace += toDrop.length;
        logger.warn('MongoDB extra indexes left in place (not dropped)', {
          model: name,
          extra: toDrop,
        });
      }
      if (toCreate.length === 0) {
        alreadyPresent.push(name);
        logger.info('MongoDB indexes already present', { model: name });
        continue;
      }
      logger.info('MongoDB creating missing indexes', {
        model: name,
        toCreate,
      });
      await model.createIndexes();
      createdOn.push(name);
      logger.info('MongoDB indexes created', {
        model: name,
        created: toCreate.length,
      });
    } catch (error) {
      logger.error('MongoDB index ensure failed', {
        model: name,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  logger.info('MongoDB indexes ensured', {
    models: registered.length,
    createdOn,
    alreadyPresent: alreadyPresent.length,
    extrasLeftInPlace,
  });
}
