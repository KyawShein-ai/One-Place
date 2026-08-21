import Tesseract from 'tesseract.js';
import { AppError } from '../../../common/errors/app-error';
import { logger } from '../../../config/logger';
import { extractNrcFields, mergeLabeledNrcText } from '../nrc-parser';
import { ensureMyanmarTessdata } from './ensure-tessdata';
import { buildOcrVariants } from './ocr-image-preprocess';
import type { OcrProvider, OcrResult } from './ocr-provider';

type TesseractWorker = Awaited<ReturnType<typeof Tesseract.createWorker>>;

function normalizeConfidence(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1 ? raw / 100 : raw;
  }
  return 0;
}

function myanmarCharCount(text: string): number {
  return (text.match(/[\u1000-\u109F]/g) ?? []).length;
}

function imageKind(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8) return 'jpeg';
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50) return 'png';
  if (buffer.length >= 4 && buffer[0] === 0x52 && buffer[1] === 0x49) return 'webp';
  return 'unknown';
}

let sharedProvider: TesseractOcrProvider | null = null;

export function getTesseractOcrProvider(): TesseractOcrProvider {
  if (!sharedProvider) {
    sharedProvider = new TesseractOcrProvider();
  }
  return sharedProvider;
}

export class TesseractOcrProvider implements OcrProvider {
  private worker: TesseractWorker | null = null;
  private workerReady: Promise<TesseractWorker> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private exitHooksRegistered = false;

  private registerExitHooks(worker: TesseractWorker): void {
    if (this.exitHooksRegistered) return;
    this.exitHooksRegistered = true;
    const shutdown = () => {
      void worker.terminate();
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  }

  private async getWorker(): Promise<TesseractWorker> {
    if (this.worker) return this.worker;
    if (this.workerReady) return this.workerReady;

    this.workerReady = (async () => {
      const langPath = await ensureMyanmarTessdata();
      const worker = await Tesseract.createWorker('mya+eng', 1, {
        langPath,
        cachePath: langPath,
        gzip: true,
      });

      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });

      this.worker = worker;
      this.registerExitHooks(worker);
      return worker;
    })().catch((error) => {
      this.workerReady = null;
      this.worker = null;
      throw error;
    });

    return this.workerReady;
  }

  async extractTextFromImage(input: { imageBase64: string }): Promise<OcrResult> {
    let release: () => void = () => undefined;
    const previous = this.queue;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    try {
      const original = Buffer.from(input.imageBase64, 'base64');
      if (!original.length) {
        throw new AppError('Uploaded NRC image is empty.', 400, 'INVALID_OCR_IMAGE');
      }

      const variants = await buildOcrVariants(original);
      const worker = await this.getWorker();

      let mergedName: string | undefined;
      let mergedId: string | undefined;
      let bestText = '';
      let bestMyanmar = 0;
      let confidence = 0;

      const attempts: Array<{ rotateAuto: boolean }> = [{ rotateAuto: false }, { rotateAuto: true }];
      outer: for (const rotate of attempts) {
        for (const variant of variants) {
          const result = await worker.recognize(
            variant.bytes,
            rotate.rotateAuto ? { rotateAuto: true } : undefined,
          );
          const passText = result.data?.text?.trim() ?? '';
          const passConfidence = normalizeConfidence(result.data?.confidence);
          const myanmarChars = myanmarCharCount(passText);
          const fields = extractNrcFields(passText);

          logger.info('NRC OCR pass received.', {
            variant: variant.label,
            rotateAuto: rotate.rotateAuto,
            imageBytes: original.length,
            processedBytes: variant.bytes.length,
            imageKind: imageKind(variant.bytes),
            textLength: passText.length,
            myanmarCharCount: myanmarChars,
            hasNameLabel: /အမည်|အမည္|နာမည်/.test(passText),
            hasIdLabel: /အမှတ်|အမွတ္/.test(passText),
            parsedName: Boolean(fields.extractedName),
            parsedId: Boolean(fields.extractedNrcId),
            confidence: passConfidence,
          });

          if (!mergedName && fields.extractedName) {
            mergedName = fields.extractedName;
          }
          if (!mergedId && fields.extractedNrcId) {
            mergedId = fields.extractedNrcId;
          }
          if (myanmarChars > bestMyanmar) {
            bestMyanmar = myanmarChars;
            bestText = passText;
            confidence = passConfidence;
          }
          if (mergedName && mergedId) {
            break outer;
          }
        }
      }

      const text = mergeLabeledNrcText(mergedName, mergedId, bestText);
      const myanmarChars = myanmarCharCount(text);

      logger.info('NRC OCR raw result received.', {
        imageBytes: original.length,
        variantCount: variants.length,
        textLength: text.length,
        myanmarCharCount: myanmarChars,
        mergedName: Boolean(mergedName),
        mergedId: Boolean(mergedId),
        confidence,
      });

      if (!text) {
        throw new AppError('OCR could not extract text from the NRC image.', 400, 'OCR_TEXT_EMPTY');
      }
      if (myanmarChars < 4) {
        throw new AppError(
          'OCR did not read Myanmar text from the NRC. Use a clearer front-side photo.',
          400,
          'OCR_MYANMAR_TEXT_MISSING',
        );
      }

      return { text, confidence };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError(
        'OCR processing failed for the NRC image.',
        502,
        'OCR_PROCESSING_FAILED',
        error instanceof Error ? { message: error.message } : undefined,
      );
    } finally {
      release();
    }
  }
}
