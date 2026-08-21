import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { getObjectStorage } from '../storage/create-storage';
import {
  buildPrivateObjectKey,
  buildPublicObjectKey,
  keyToUploadPath,
  mimeForUploadKey,
} from '../storage/storage-keys';

function resolvePublicBaseUrl(req: Request): string {
  if (env.PUBLIC_BASE_URL) {
    return env.PUBLIC_BASE_URL.replace(/\/$/, '');
  }

  const protocol = req.protocol;
  const host = req.get('host') ?? 'localhost';
  return `${protocol}://${host}`;
}

export class UploadController {
  uploadImage = async (req: Request, res: Response): Promise<void> => {
    const file = req.file as Express.Multer.File | undefined;
    if (!file?.buffer) {
      res.status(400).json({
        success: false,
        error: { code: 'NO_FILE_PROVIDED', message: 'No file provided.' },
      });
      return;
    }

    const key = buildPublicObjectKey(file.originalname);
    const contentType = file.mimetype || mimeForUploadKey(key);
    await getObjectStorage().putObject(key, file.buffer, contentType);

    const publicPath = keyToUploadPath(key);
    const url = `${resolvePublicBaseUrl(req)}${publicPath}`;

    res.status(201).json({
      success: true,
      data: {
        url,
        path: publicPath,
      },
    });
  };

  uploadDocument = async (req: Request, res: Response): Promise<void> => {
    const file = req.file as Express.Multer.File | undefined;
    if (!file?.buffer) {
      res.status(400).json({
        success: false,
        error: { code: 'NO_FILE_PROVIDED', message: 'No file provided.' },
      });
      return;
    }

    const userId = req.user?.sub;
    if (!userId) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
      });
      return;
    }

    const key = buildPrivateObjectKey(userId, file.originalname);
    if (!key.startsWith(`private/${userId}/`)) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_IMAGE_PATH', message: 'Invalid document path.' },
      });
      return;
    }

    const contentType = file.mimetype || mimeForUploadKey(key);
    await getObjectStorage().putObject(key, file.buffer, contentType);

    const storedPath = keyToUploadPath(key);
    res.status(201).json({
      success: true,
      data: {
        path: storedPath,
      },
    });
  };
}
