import type { Request, Response } from 'express';
import fs from 'fs';
import { AppError } from '../../common/errors/app-error';
import { getObjectStorage } from '../storage/create-storage';
import { mimeForUploadKey, uploadPathToKey } from '../storage/storage-keys';
import type { ObjectStorage } from '../storage/storage.types';

const PRIVATE_PREFIX = '/uploads/private/';

export function isPrivateDocumentPath(filePath: string): boolean {
  return filePath.startsWith(PRIVATE_PREFIX);
}

export function assertOwnedPrivatePath(userId: string, filePath?: string): void {
  if (!filePath) return;
  if (!isPrivateDocumentPath(filePath)) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
  if (filePath.includes('..') || filePath.includes('\\')) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
  const ownedPrefix = `${PRIVATE_PREFIX}${userId}/`;
  if (!filePath.startsWith(ownedPrefix)) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
}

function storageOrDefault(storage?: ObjectStorage): ObjectStorage {
  return storage ?? getObjectStorage();
}

export async function readOwnedPrivateFile(
  userId: string,
  filePath: string,
  storage?: ObjectStorage,
): Promise<Buffer> {
  assertOwnedPrivatePath(userId, filePath);
  const key = uploadPathToKey(filePath);
  if (!key.startsWith(`private/${userId}/`)) {
    throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
  }
  try {
    return await storageOrDefault(storage).getObject(key);
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') {
      throw new AppError('NRC image file was not found.', 400, 'NRC_IMAGE_NOT_FOUND');
    }
    throw error;
  }
}

export class DocumentsService {
  constructor(private readonly storageOverride?: ObjectStorage) {}

  private storage(): ObjectStorage {
    return this.storageOverride ?? getObjectStorage();
  }

  assertAuthorizedPrivatePath(userId: string, role: string, requestedPath: string): string {
    if (
      !isPrivateDocumentPath(requestedPath) ||
      requestedPath.includes('..') ||
      requestedPath.includes('\\')
    ) {
      throw new AppError('Document not found.', 404, 'NOT_FOUND');
    }

    const ownedPrefix = `${PRIVATE_PREFIX}${userId}/`;
    if (role !== 'admin' && !requestedPath.startsWith(ownedPrefix)) {
      throw new AppError('Document not found.', 404, 'NOT_FOUND');
    }

    return uploadPathToKey(requestedPath);
  }

  async readAuthorizedFile(userId: string, role: string, requestedPath: string): Promise<Buffer> {
    const key = this.assertAuthorizedPrivatePath(userId, role, requestedPath);
    try {
      return await this.storage().getObject(key);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('Document not found.', 404, 'NOT_FOUND');
    }
  }

  sendBytes(
    _req: Request,
    res: Response,
    body: Buffer,
    contentType: string,
    cache: 'private' | 'public' = 'private',
  ): void {
    res.setHeader(
      'Cache-Control',
      cache === 'private' ? 'private, max-age=300' : 'public, max-age=600',
    );
    res.setHeader('Content-Type', contentType);
    res.status(200).send(body);
  }

  /**
   * Path checks only (ownership, traversal). No storage I/O.
   * Used by Store list photo eligibility before an async usability check.
   */
  resolveOwnedPrivateAbsolute(userId: string, filePath: string): string {
    assertOwnedPrivatePath(userId, filePath);
    if (!isPrivateDocumentPath(filePath) || filePath.includes('..') || filePath.includes('\\')) {
      throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
    }
    const key = uploadPathToKey(filePath);
    if (!key.startsWith(`private/${userId}/`)) {
      throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
    }
    return filePath;
  }

  async isUsablePrivateImage(userId: string, filePath: string): Promise<boolean> {
    try {
      assertOwnedPrivatePath(userId, filePath);
      const key = uploadPathToKey(filePath);
      const info = await this.storage().stat(key);
      return info != null && info.size >= 512;
    } catch {
      return false;
    }
  }

  /** @deprecated Prefer isUsablePrivateImage — retained for local absolute-path callers. */
  isUsablePublicImage(absolutePath: string): boolean {
    try {
      const stat = fs.statSync(absolutePath);
      return stat.isFile() && stat.size >= 512;
    } catch {
      return false;
    }
  }

  async isUsablePublicImageAsync(absoluteOrUploadPath: string): Promise<boolean> {
    try {
      if (absoluteOrUploadPath.startsWith('/uploads/')) {
        const key = uploadPathToKey(absoluteOrUploadPath);
        const info = await this.storage().stat(key);
        return info != null && info.size >= 512;
      }
      const stat = await fs.promises.stat(absoluteOrUploadPath);
      return stat.isFile() && stat.size >= 512;
    } catch {
      return false;
    }
  }

  mimeForPath(filePath: string): string {
    return mimeForUploadKey(filePath);
  }
}
