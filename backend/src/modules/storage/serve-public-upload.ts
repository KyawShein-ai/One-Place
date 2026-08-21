import type { NextFunction, Request, Response } from 'express';
import { getObjectStorage } from '../storage/create-storage';
import { isPrivateStorageKey, mimeForUploadKey } from '../storage/storage-keys';

/**
 * Serves public `/uploads/{key}` objects through ObjectStorage.
 * Private keys are never served here (404 JSON) — use /api/v1/documents.
 */
export async function servePublicUpload(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const raw = (req.path || '').replace(/^\/+/, '');
    if (!raw || raw.includes('..') || raw.includes('\\')) {
      res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'The requested item was not found.' },
      });
      return;
    }

    if (isPrivateStorageKey(raw)) {
      res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'The requested item was not found.' },
      });
      return;
    }

    const storage = getObjectStorage();
    const body = await storage.getObject(raw);
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.setHeader('Content-Type', mimeForUploadKey(raw));
    res.status(200).send(body);
  } catch {
    next();
  }
}
