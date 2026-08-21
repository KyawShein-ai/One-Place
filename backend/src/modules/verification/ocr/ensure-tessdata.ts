import fs from 'fs';
import path from 'path';
import { AppError } from '../../../common/errors/app-error';
import { logger } from '../../../config/logger';

const LANGUAGES = ['mya', 'eng'] as const;
const MIN_TRAINEDDATA_BYTES = 50_000;

export function traineddataFile(dir: string, lang: string): string {
  return path.join(dir, `${lang}.traineddata.gz`);
}

export function isUsableTessdataFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  return stat.isFile() && stat.size >= MIN_TRAINEDDATA_BYTES;
}

export function dirHasBothLanguages(dir: string): boolean {
  return LANGUAGES.every((lang) => isUsableTessdataFile(traineddataFile(dir, lang)));
}

export function candidateTessdataDirs(cwd = process.cwd(), dirname = __dirname): string[] {
  return [
    path.resolve(cwd, 'tessdata'),
    path.resolve(cwd, 'backend', 'tessdata'),
    path.resolve(dirname, '..', '..', '..', '..', 'tessdata'),
    path.resolve(dirname, '..', '..', '..', '..', '..', 'tessdata'),
  ];
}

export function findLocalTessdata(cwd = process.cwd(), dirname = __dirname): string | undefined {
  for (const dir of candidateTessdataDirs(cwd, dirname)) {
    if (dirHasBothLanguages(dir)) {
      return dir;
    }
  }
  return undefined;
}

function preferredInstallDir(cwd = process.cwd(), dirname = __dirname): string {
  const existing = findLocalTessdata(cwd, dirname);
  if (existing) return existing;
  if (fs.existsSync(path.join(cwd, 'package.json'))) {
    return path.resolve(cwd, 'tessdata');
  }
  return path.resolve(dirname, '..', '..', '..', '..', 'tessdata');
}

function traineddataUrl(lang: string): string {
  return `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`;
}

async function downloadLang(dir: string, lang: string): Promise<void> {
  const dest = traineddataFile(dir, lang);
  const response = await fetch(traineddataUrl(lang));
  if (!response.ok) {
    throw new AppError(
      `Unable to download ${lang} OCR language data.`,
      502,
      'OCR_LANGDATA_DOWNLOAD_FAILED',
      { language: lang, status: response.status },
    );
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < MIN_TRAINEDDATA_BYTES) {
    throw new AppError(
      `Downloaded ${lang} OCR language data is incomplete.`,
      502,
      'OCR_LANGDATA_INVALID',
      { language: lang, bytes: bytes.length },
    );
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dest, bytes);
}

export type TessdataEnsureOptions = {
  /** When false, never download — fail if packs are missing. Production must be false. */
  allowDownload?: boolean;
  cwd?: string;
  dirname?: string;
};

/**
 * Resolve local Myanmar+English tessdata.
 * Production must bake packs into the deploy artifact (see `npm run tessdata:prepare`).
 * Runtime download is allowed only outside production.
 */
export async function ensureMyanmarTessdata(options: TessdataEnsureOptions = {}): Promise<string> {
  const cwd = options.cwd ?? process.cwd();
  const dirname = options.dirname ?? __dirname;
  const allowDownload = options.allowDownload ?? process.env.NODE_ENV !== 'production';

  let dir = findLocalTessdata(cwd, dirname);
  if (!dir) {
    if (!allowDownload) {
      throw new AppError(
        'Myanmar OCR language data is not available locally (mya.traineddata.gz / eng.traineddata.gz). ' +
          'Bake tessdata into the deploy artifact with `npm run tessdata:prepare` during build. ' +
          'Production does not download language packs at runtime.',
        502,
        'OCR_LANGDATA_MISSING',
        { candidates: candidateTessdataDirs(cwd, dirname) },
      );
    }
    dir = preferredInstallDir(cwd, dirname);
    logger.warn('Local Myanmar OCR language data was not found. Attempting one-time local install.', {
      dir,
      candidates: candidateTessdataDirs(cwd, dirname),
    });
    fs.mkdirSync(dir, { recursive: true });
    for (const lang of LANGUAGES) {
      if (!isUsableTessdataFile(traineddataFile(dir, lang))) {
        await downloadLang(dir, lang);
      }
    }
  }

  if (!dirHasBothLanguages(dir)) {
    throw new AppError(
      'Myanmar OCR language data is not available locally (mya.traineddata / eng.traineddata).',
      502,
      'OCR_LANGDATA_MISSING',
      { dir },
    );
  }

  logger.info('OCR will use local language data.', {
    dir,
    myaBytes: fs.statSync(traineddataFile(dir, 'mya')).size,
    engBytes: fs.statSync(traineddataFile(dir, 'eng')).size,
  });
  return dir;
}

/** Synchronous production boot check — no network. */
export function assertTessdataPresentForProduction(options?: {
  cwd?: string;
  dirname?: string;
}): string {
  const dir = findLocalTessdata(options?.cwd, options?.dirname);
  if (!dir) {
    throw new Error(
      'OCR tessdata (mya.traineddata.gz + eng.traineddata.gz) must be present in production. ' +
        'Run `npm run tessdata:prepare` during the Railway/CI build so packs are baked into the deploy artifact. ' +
        'Runtime download is disabled in production.',
    );
  }
  return dir;
}
