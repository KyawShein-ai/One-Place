import { env } from '../../config/env';
import { LocalDiskStorage } from './local-disk.storage';
import { S3CompatibleStorage } from './s3-compatible.storage';
import type { ObjectStorage, StorageDriverName } from './storage.types';

let singleton: ObjectStorage | undefined;

export type StorageFactoryConfig = {
  STORAGE_DRIVER: StorageDriverName;
  STORAGE_S3_BUCKET?: string;
  STORAGE_S3_REGION?: string;
  STORAGE_S3_ACCESS_KEY_ID?: string;
  STORAGE_S3_SECRET_ACCESS_KEY?: string;
  STORAGE_S3_ENDPOINT?: string;
  STORAGE_S3_FORCE_PATH_STYLE?: boolean;
  STORAGE_S3_KEY_PREFIX?: string;
};

export function createObjectStorage(config: StorageFactoryConfig = env): ObjectStorage {
  if (config.STORAGE_DRIVER === 's3') {
    if (
      !config.STORAGE_S3_BUCKET ||
      !config.STORAGE_S3_REGION ||
      !config.STORAGE_S3_ACCESS_KEY_ID ||
      !config.STORAGE_S3_SECRET_ACCESS_KEY
    ) {
      throw new Error(
        'STORAGE_DRIVER=s3 requires STORAGE_S3_BUCKET, STORAGE_S3_REGION, STORAGE_S3_ACCESS_KEY_ID, and STORAGE_S3_SECRET_ACCESS_KEY.',
      );
    }
    return new S3CompatibleStorage({
      bucket: config.STORAGE_S3_BUCKET,
      region: config.STORAGE_S3_REGION,
      accessKeyId: config.STORAGE_S3_ACCESS_KEY_ID,
      secretAccessKey: config.STORAGE_S3_SECRET_ACCESS_KEY,
      endpoint: config.STORAGE_S3_ENDPOINT,
      forcePathStyle: config.STORAGE_S3_FORCE_PATH_STYLE,
      keyPrefix: config.STORAGE_S3_KEY_PREFIX,
    });
  }

  return new LocalDiskStorage();
}

export function getObjectStorage(): ObjectStorage {
  if (!singleton) {
    singleton = createObjectStorage();
  }
  return singleton;
}

/** Test helper — reset cached driver between cases. */
export function resetObjectStorageForTests(instance?: ObjectStorage): void {
  singleton = instance;
}
