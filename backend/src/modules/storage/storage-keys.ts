import path from 'path';
import { AppError } from '../../common/errors/app-error';

const UPLOADS_PREFIX = '/uploads/';

/** Convert `/uploads/...` API path to storage key. */
export function uploadPathToKey(filePath: string): string {
  const trimmed = filePath.trim();
  if (!trimmed.startsWith(UPLOADS_PREFIX)) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
  const key = trimmed.slice(UPLOADS_PREFIX.length);
  if (!key || key.includes('..') || key.includes('\\') || path.isAbsolute(key)) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
  return key;
}

/** Convert storage key to `/uploads/...` API path. */
export function keyToUploadPath(key: string): string {
  const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
  return `${UPLOADS_PREFIX}${normalized}`;
}

export function isPrivateStorageKey(key: string): boolean {
  return key.startsWith('private/') || key === 'private';
}

export function mimeForUploadKey(key: string): string {
  const ext = path.extname(key).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.heic' || ext === '.heif') return 'image/heic';
  return 'image/jpeg';
}

function safeFilename(originalname: string): string {
  const ext = path.extname(originalname).toLowerCase() || '.jpg';
  const safeBase = path
    .basename(originalname, path.extname(originalname))
    .replace(/[^a-z0-9._-]/gi, '_')
    .slice(0, 80);
  return `${Date.now()}_${safeBase}${ext}`;
}

function yearMonth(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function buildPublicObjectKey(originalname: string, now = new Date()): string {
  return `${yearMonth(now)}/${safeFilename(originalname)}`;
}

export function buildPrivateObjectKey(
  userId: string,
  originalname: string,
  now = new Date(),
): string {
  return `private/${userId}/${yearMonth(now)}/${safeFilename(originalname)}`;
}
