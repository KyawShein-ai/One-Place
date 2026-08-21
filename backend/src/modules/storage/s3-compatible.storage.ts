import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { AppError } from '../../common/errors/app-error';
import type { ObjectStorage, StoredObjectStat } from './storage.types';

export type S3CompatibleStorageConfig = {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Optional custom endpoint for R2 / MinIO / other S3-compatible APIs. */
  endpoint?: string;
  forcePathStyle?: boolean;
  /** Optional key prefix inside the bucket (no leading/trailing slash). */
  keyPrefix?: string;
};

/**
 * S3-compatible object storage (AWS S3, Cloudflare R2, MinIO, etc.).
 * Private and public objects share the bucket; authorization remains in the API.
 * Objects are never given public ACLs by this driver — public media is served
 * via the API `/uploads` proxy (or a future CDN in front of the same keys).
 */
export class S3CompatibleStorage implements ObjectStorage {
  readonly driver = 's3' as const;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly keyPrefix: string;

  constructor(config: S3CompatibleStorageConfig) {
    this.bucket = config.bucket;
    this.keyPrefix = (config.keyPrefix ?? '').replace(/^\/+|\/+$/g, '');
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle ?? Boolean(config.endpoint),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  private objectKey(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.includes('..')) {
      throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
    }
    return this.keyPrefix ? `${this.keyPrefix}/${normalized}` : normalized;
  }

  async putObject(key: string, body: Buffer, contentType?: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(key),
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getObject(key: string): Promise<Buffer> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(key),
        }),
      );
      const bytes = await result.Body?.transformToByteArray();
      if (!bytes) {
        throw new AppError('Document not found.', 404, 'NOT_FOUND');
      }
      return Buffer.from(bytes);
    } catch (error) {
      if (error instanceof AppError) throw error;
      const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
      if (name === 'NoSuchKey' || name === 'NotFound') {
        throw new AppError('Document not found.', 404, 'NOT_FOUND');
      }
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    const info = await this.stat(key);
    return info != null;
  }

  async stat(key: string): Promise<StoredObjectStat | null> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(key),
        }),
      );
      return {
        size: result.ContentLength ?? 0,
        contentType: result.ContentType,
      };
    } catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
      const status =
        error && typeof error === 'object' && '$metadata' in error
          ? (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
          : undefined;
      if (name === 'NotFound' || name === 'NoSuchKey' || status === 404) {
        return null;
      }
      throw error;
    }
  }

  resolveLocalAbsolutePath(_key: string): string | null {
    return null;
  }
}
