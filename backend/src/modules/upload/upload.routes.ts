import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { authenticate, requireActiveAccount } from '../../common/middlewares/auth';
import { assertUploadedImageSignature } from './assert-uploaded-image';
import { UploadController } from './upload.controller';

const uploadController = new UploadController();
export const uploadRouter = Router();

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  // Android pickers often send octet-stream; extension + magic bytes still gate the file.
  'application/octet-stream',
]);

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);

function imageFileFilter(
  _req: unknown,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback,
): void {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXT.has(ext) || !ALLOWED_MIMES.has(mime)) {
    cb(new Error('INVALID_FILE_TYPE'));
    return;
  }
  cb(null, true);
}

/** Memory storage — bytes are written through ObjectStorage (local or S3-compatible). */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFileFilter,
});

uploadRouter.post(
  '/image',
  authenticate,
  requireActiveAccount,
  upload.single('image'),
  assertUploadedImageSignature,
  uploadController.uploadImage,
);

uploadRouter.post(
  '/document',
  authenticate,
  requireActiveAccount,
  upload.single('image'),
  assertUploadedImageSignature,
  uploadController.uploadDocument,
);
