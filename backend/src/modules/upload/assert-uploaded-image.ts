import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../common/errors/app-error';
import { assertImageSignature } from './image-signature';

export function assertUploadedImageSignature(req: Request, _res: Response, next: NextFunction): void {
  const file = req.file;
  if (!file) {
    next();
    return;
  }

  try {
    const header =
      file.buffer && file.buffer.length > 0
        ? file.buffer.subarray(0, Math.min(16, file.buffer.length))
        : null;
    if (!header) {
      next();
      return;
    }
    assertImageSignature(header);
    next();
  } catch (error) {
    if (error instanceof AppError) {
      next(error);
      return;
    }
    next(new AppError('Only JPEG, PNG, WebP, and HEIC images are allowed.', 400, 'INVALID_FILE_TYPE'));
  }
}
