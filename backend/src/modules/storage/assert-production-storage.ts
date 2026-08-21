/**
 * Production upload durability.
 *
 * Railway (and most PaaS) container disks are ephemeral. Uploads must use
 * S3-compatible object storage, or an explicitly acknowledged persistent volume.
 */
export type StorageProductionSafetyConfig = {
  NODE_ENV: 'development' | 'test' | 'production';
  STORAGE_DRIVER: 'local' | 's3';
  STORAGE_ALLOW_EPHEMERAL_LOCAL: boolean;
  STORAGE_S3_BUCKET?: string;
  STORAGE_S3_REGION?: string;
  STORAGE_S3_ACCESS_KEY_ID?: string;
  STORAGE_S3_SECRET_ACCESS_KEY?: string;
};

export function assertProductionStorageSafety(config: StorageProductionSafetyConfig): void {
  if (config.NODE_ENV !== 'production') {
    return;
  }

  if (config.STORAGE_DRIVER === 'local') {
    if (!config.STORAGE_ALLOW_EPHEMERAL_LOCAL) {
      throw new Error(
        'STORAGE_DRIVER=local is not allowed in production without STORAGE_ALLOW_EPHEMERAL_LOCAL=true. ' +
          'Configure STORAGE_DRIVER=s3 with S3-compatible credentials for durable uploads, ' +
          'or mount a persistent volume and set STORAGE_ALLOW_EPHEMERAL_LOCAL=true.',
      );
    }
    return;
  }

  if (config.STORAGE_DRIVER === 's3') {
    if (
      !config.STORAGE_S3_BUCKET ||
      !config.STORAGE_S3_REGION ||
      !config.STORAGE_S3_ACCESS_KEY_ID ||
      !config.STORAGE_S3_SECRET_ACCESS_KEY
    ) {
      throw new Error(
        'STORAGE_DRIVER=s3 requires STORAGE_S3_BUCKET, STORAGE_S3_REGION, STORAGE_S3_ACCESS_KEY_ID, and STORAGE_S3_SECRET_ACCESS_KEY in production.',
      );
    }
  }
}
