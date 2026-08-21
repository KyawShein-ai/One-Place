import { AppError } from '../../common/errors/app-error';

export type DetectedImageKind = 'jpeg' | 'png' | 'webp' | 'heic';

export function detectImageSignature(buffer: Buffer): DetectedImageKind | null {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return 'jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12).toLowerCase();
    if (['heic', 'heif', 'heix', 'mif1', 'msf1'].includes(brand)) {
      return 'heic';
    }
  }
  return null;
}

export function assertImageSignature(buffer: Buffer): DetectedImageKind {
  const kind = detectImageSignature(buffer);
  if (!kind) {
    throw new AppError('Only JPEG, PNG, WebP, and HEIC images are allowed.', 400, 'INVALID_FILE_TYPE');
  }
  return kind;
}
