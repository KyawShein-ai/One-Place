import { AppError } from '../../../common/errors/app-error';
import type { OcrProvider, OcrResult } from './ocr-provider';
import { getTesseractOcrProvider } from './tesseract-ocr-provider';

function looksLikeImage(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const png = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const riff = buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;
  return jpeg || png || riff;
}

export class MockOcrProvider implements OcrProvider {
  async extractTextFromImage(input: { imageBase64: string }): Promise<OcrResult> {
    const buffer = Buffer.from(input.imageBase64, 'base64');
    if (!buffer.length) {
      throw new AppError('Unable to decode OCR payload.', 400, 'INVALID_OCR_IMAGE');
    }

    if (!looksLikeImage(buffer)) {
      throw new AppError(
        'NRC OCR requires a real image. Typed or fabricated text is not accepted.',
        400,
        'INVALID_OCR_IMAGE',
      );
    }

    return getTesseractOcrProvider().extractTextFromImage(input);
  }
}
