/**
 * OCR-only intermediates. Does not overwrite the uploaded private NRC file.
 *
 * Pink NRC cards: red labels and dark fill must stay; the light geometric
 * pattern must drop. Aggressive grayscale+contrast can wipe red အမည်.
 */

type Rgba = { data: Uint8Array; width: number; height: number };

export type OcrImageVariant = {
  label: 'original' | 'ink' | 'crop-ink' | 'gray';
  bytes: Buffer;
};

function isJpeg(buffer: Buffer): boolean {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8;
}

function isPng(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50;
}

function luminance(r: number, g: number, b: number): number {
  return Math.round(0.299 * r + 0.587 * g + 0.114 * b);
}

function cloneRgba(image: Rgba): Rgba {
  return { data: new Uint8Array(image.data), width: image.width, height: image.height };
}

function contrastStretch(pixels: Uint8Array): void {
  let min = 255;
  let max = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const y = pixels[i];
    if (y < min) min = y;
    if (y > max) max = y;
  }
  const span = Math.max(1, max - min);
  for (let i = 0; i < pixels.length; i += 4) {
    const stretched = Math.round(((pixels[i] - min) * 255) / span);
    pixels[i] = stretched;
    pixels[i + 1] = stretched;
    pixels[i + 2] = stretched;
  }
}

function scaleNearest(image: Rgba, scale: number): Rgba {
  if (scale <= 1) return image;
  const width = image.width * scale;
  const height = image.height * scale;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const srcY = Math.min(image.height - 1, Math.floor(y / scale));
    for (let x = 0; x < width; x += 1) {
      const srcX = Math.min(image.width - 1, Math.floor(x / scale));
      const src = (srcY * image.width + srcX) * 4;
      const dest = (y * width + x) * 4;
      data[dest] = image.data[src];
      data[dest + 1] = image.data[src + 1];
      data[dest + 2] = image.data[src + 2];
      data[dest + 3] = image.data[src + 3];
    }
  }
  return { data, width, height };
}

/**
 * Dark printed/handwritten values and darker red labels → black.
 * Light pink pattern → white. Light pink has high luminance, so it stays white.
 */
function applyInkMask(image: Rgba): void {
  for (let i = 0; i < image.data.length; i += 4) {
    const r = image.data[i];
    const g = image.data[i + 1];
    const b = image.data[i + 2];
    const y = luminance(r, g, b);
    const chromaRed = r - Math.max(g, b);
    const isDarkInk = y < 120;
    const isRedLabel = chromaRed > 40 && y < 165 && r - g > 25;
    const value = isDarkInk || isRedLabel ? 0 : 255;
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
}

/** Darken red labels in grayscale without wiping them against pink. */
function darkenRedThenGrayscale(image: Rgba): void {
  for (let i = 0; i < image.data.length; i += 4) {
    const r = image.data[i];
    const g = image.data[i + 1];
    const b = image.data[i + 2];
    const y = luminance(r, g, b);
    const chromaRed = r - Math.max(g, b);
    let out = y;
    if (chromaRed > 30 && y < 180) {
      out = Math.max(0, y - chromaRed);
    }
    image.data[i] = out;
    image.data[i + 1] = out;
    image.data[i + 2] = out;
    image.data[i + 3] = 255;
  }
}

function cropLeft(image: Rgba, fraction: number): Rgba {
  const cut = Math.min(image.width - 8, Math.max(0, Math.floor(image.width * fraction)));
  const width = image.width - cut;
  if (cut <= 0 || width < 8) return image;
  const data = new Uint8Array(width * image.height * 4);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = (y * image.width + x + cut) * 4;
      const dest = (y * width + x) * 4;
      data[dest] = image.data[src];
      data[dest + 1] = image.data[src + 1];
      data[dest + 2] = image.data[src + 2];
      data[dest + 3] = image.data[src + 3];
    }
  }
  return { data, width, height: image.height };
}

async function decodeImage(buffer: Buffer): Promise<Rgba | null> {
  if (isPng(buffer)) {
    const { PNG } = await import('pngjs');
    const png = PNG.sync.read(buffer);
    return { data: Uint8Array.from(png.data), width: png.width, height: png.height };
  }
  if (isJpeg(buffer)) {
    const jpeg = await import('jpeg-js');
    const decoded = jpeg.decode(buffer, { maxMemoryUsageInMB: 64, useTArray: true });
    return { data: Uint8Array.from(decoded.data), width: decoded.width, height: decoded.height };
  }
  return null;
}

async function encodePng(image: Rgba): Promise<Buffer> {
  const { PNG } = await import('pngjs');
  const png = new PNG({ width: image.width, height: image.height });
  png.data = Buffer.from(image.data);
  return PNG.sync.write(png);
}

function scaledSource(decoded: Rgba): Rgba {
  const minEdge = Math.min(decoded.width, decoded.height);
  const scale = minEdge < 900 ? (minEdge < 450 ? 3 : 2) : 1;
  return scaleNearest(decoded, scale);
}

export async function buildOcrVariants(buffer: Buffer): Promise<OcrImageVariant[]> {
  const variants: OcrImageVariant[] = [{ label: 'original', bytes: buffer }];
  try {
    const decoded = await decodeImage(buffer);
    if (!decoded || decoded.width < 8 || decoded.height < 8) {
      return variants;
    }
    const scaled = scaledSource(decoded);

    const ink = cloneRgba(scaled);
    applyInkMask(ink);
    variants.push({ label: 'ink', bytes: await encodePng(ink) });

    const cropped = cropLeft(cloneRgba(scaled), 0.3);
    applyInkMask(cropped);
    variants.push({ label: 'crop-ink', bytes: await encodePng(cropped) });

    const gray = cloneRgba(scaled);
    darkenRedThenGrayscale(gray);
    contrastStretch(gray.data);
    variants.push({ label: 'gray', bytes: await encodePng(gray) });
  } catch {
    return variants;
  }
  return variants;
}

export async function preprocessOcrImage(buffer: Buffer): Promise<Buffer> {
  const variants = await buildOcrVariants(buffer);
  return variants.find((variant) => variant.label === 'ink')?.bytes ?? variants[0].bytes;
}
