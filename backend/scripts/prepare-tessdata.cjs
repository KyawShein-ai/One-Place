/**
 * Downloads Myanmar + English Tesseract language packs into ./tessdata.
 * Intended for CI / Railway build steps so production never downloads at runtime.
 *
 * Usage (from backend/):
 *   node scripts/prepare-tessdata.cjs
 *   npm run tessdata:prepare
 */
const fs = require('fs');
const path = require('path');

const LANGUAGES = ['mya', 'eng'];
const MIN_BYTES = 50_000;
const OUT_DIR = path.resolve(__dirname, '..', 'tessdata');

function urlFor(lang) {
  return `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`;
}

function isUsable(filePath) {
  if (!fs.existsSync(filePath)) return false;
  return fs.statSync(filePath).size >= MIN_BYTES;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const lang of LANGUAGES) {
    const dest = path.join(OUT_DIR, `${lang}.traineddata.gz`);
    if (isUsable(dest)) {
      console.log(`[tessdata] present: ${dest}`);
      continue;
    }
    console.log(`[tessdata] downloading ${lang}...`);
    const response = await fetch(urlFor(lang));
    if (!response.ok) {
      throw new Error(`Failed to download ${lang}: HTTP ${response.status}`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < MIN_BYTES) {
      throw new Error(`Downloaded ${lang} pack is too small (${bytes.length} bytes)`);
    }
    fs.writeFileSync(dest, bytes);
    console.log(`[tessdata] wrote ${dest} (${bytes.length} bytes)`);
  }
  console.log('[tessdata] ready');
}

main().catch((error) => {
  console.error('[tessdata] prepare failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
