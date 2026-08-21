import { env } from '../../../config/env';
import type { OcrProvider } from './ocr-provider';
import { MockOcrProvider } from './mock-ocr-provider';
import { getTesseractOcrProvider } from './tesseract-ocr-provider';

let provider: OcrProvider | null = null;

export function getOcrProvider(): OcrProvider {
  if (provider) {
    return provider;
  }

  provider = env.OCR_PROVIDER === 'tesseract' ? getTesseractOcrProvider() : new MockOcrProvider();
  return provider;
}
