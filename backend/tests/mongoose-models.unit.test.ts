import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import {
  EXPECTED_MONGOOSE_MODELS,
  registerMongooseModels,
} from '../src/config/mongoose-models';
import { shouldEnsureMongoIndexesOnStartup } from '../src/config/database';

describe('mongoose model registration', () => {
  it('registers every schema-backed model before createIndexes', () => {
    registerMongooseModels();
    const names = mongoose.modelNames();
    for (const name of EXPECTED_MONGOOSE_MODELS) {
      expect(names, `missing model ${name}`).toContain(name);
    }
  });
});

describe('shouldEnsureMongoIndexesOnStartup', () => {
  it('runs only in production', () => {
    expect(shouldEnsureMongoIndexesOnStartup('production')).toBe(true);
    expect(shouldEnsureMongoIndexesOnStartup('development')).toBe(false);
    expect(shouldEnsureMongoIndexesOnStartup('test')).toBe(false);
  });
});
