export function createDefaultAvatarUrl(seed: string, displayName?: string): string {
  const initialsSeed = (displayName?.trim() || seed.trim() || 'One Place').replace(/\s+/g, ' ');
  // Use PNG — Flutter NetworkImage cannot decode SVG.
  return `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(initialsSeed)}`;
}

/** Convert known unsupported avatar URLs (SVG) into Flutter-decodable raster URLs. */
export function normalizeAvatarUrl(url?: string | null): string | undefined {
  if (!url) {
    return undefined;
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return undefined;
  }

  // DiceBear SVG → PNG
  if (trimmed.includes('api.dicebear.com') && trimmed.includes('/svg')) {
    return trimmed.replace('/svg', '/png');
  }

  // Generic .svg URLs are not usable by Flutter Image.network
  if (/\.svg(\?|#|$)/i.test(trimmed)) {
    return undefined;
  }

  return trimmed;
}
