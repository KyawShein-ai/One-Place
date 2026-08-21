/**
 * Object-storage abstraction for public and private uploads.
 * Logical keys match historical on-disk layout under /uploads/:
 *   public:  {YYYY-MM}/{filename}
 *   private: private/{userId}/{YYYY-MM}/{filename}
 * API paths remain `/uploads/{key}` for DB/URL compatibility.
 */
export type StorageDriverName = 'local' | 's3';

export type StoredObjectStat = {
  size: number;
  contentType?: string;
};

export interface ObjectStorage {
  readonly driver: StorageDriverName;

  /** Persist bytes at a relative key (no leading slash, no `uploads/` prefix). */
  putObject(key: string, body: Buffer, contentType?: string): Promise<void>;

  /** Read object bytes. Throws AppError-compatible errors via callers. */
  getObject(key: string): Promise<Buffer>;

  /** True when the object exists and is a regular file/object. */
  exists(key: string): Promise<boolean>;

  /** Size (and optional content type) when present. */
  stat(key: string): Promise<StoredObjectStat | null>;

  /**
   * Absolute filesystem path when the driver stores on local disk.
   * Returns null for remote drivers (callers must use getObject).
   */
  resolveLocalAbsolutePath(key: string): string | null;
}
