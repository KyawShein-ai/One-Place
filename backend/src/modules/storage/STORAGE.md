/**
 * Deployment notes — durable upload storage (P2-2-01)
 *
 * Problem
 * --------
 * Local process disk under `src/uploads` / `dist/src/uploads` is ephemeral on
 * Railway. Product images, chat media, and private NRC/business documents would
 * disappear on redeploy while MongoDB still references `/uploads/...` paths.
 *
 * What this phase implements
 * --------------------------
 * - ObjectStorage abstraction (`local` | `s3`)
 * - Local disk driver for development/test (unchanged path layout)
 * - S3-compatible driver (@aws-sdk/client-s3) for AWS S3, R2, MinIO, etc.
 * - Production boot guard: local driver forbidden unless explicitly opted in
 * - API paths remain `/uploads/{key}` (no blind DB migration)
 * - `/uploads/private` stays blocked from public static access
 * - Private documents still require authenticated `/api/v1/documents` (+ ownership/admin)
 *
 * Required production configuration (recommended)
 * -----------------------------------------------
 * STORAGE_DRIVER=s3
 * STORAGE_S3_BUCKET=your-bucket
 * STORAGE_S3_REGION=auto-or-region
 * STORAGE_S3_ACCESS_KEY_ID=...
 * STORAGE_S3_SECRET_ACCESS_KEY=...
 * STORAGE_S3_ENDPOINT=https://...   # required for R2/MinIO; omit for AWS
 * STORAGE_S3_FORCE_PATH_STYLE=true  # often required for MinIO/R2
 * STORAGE_S3_KEY_PREFIX=one-place   # optional namespace inside the bucket
 * PUBLIC_BASE_URL=https://api.example.com
 *
 * Escape hatch (persistent volume only)
 * -------------------------------------
 * If you mount a durable Railway volume at the uploads directory:
 * STORAGE_DRIVER=local
 * STORAGE_ALLOW_EPHEMERAL_LOCAL=true
 * You must ensure the volume path matches the runtime uploads root and
 * survives redeploys. Prefer S3-compatible storage for multi-instance.
 *
 * Not done in this phase
 * ----------------------
 * - Migrating existing DB image paths or copying historical local files
 * - CDN / public-bucket ACLs (objects stay private in the bucket; API proxies public keys)
 * - Tessdata / OCR pack durability (P2-2 P1)
 */
