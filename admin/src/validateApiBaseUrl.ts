/**
 * Validates Admin SPA API base URL for production builds.
 * Kept free of Vite imports so Node can unit-test / script-check it.
 */
export function isLoopbackApiHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost')
  );
}

export type ApiBaseUrlValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; reason: string };

export function validateProductionApiBaseUrl(raw: string | undefined): ApiBaseUrlValidationResult {
  if (!raw || !raw.trim()) {
    return {
      ok: false,
      reason: 'VITE_API_BASE_URL is required for production builds.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'VITE_API_BASE_URL must be a valid absolute URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: 'VITE_API_BASE_URL must use https:// for production builds.',
    };
  }

  if (isLoopbackApiHost(parsed.hostname)) {
    return {
      ok: false,
      reason: 'VITE_API_BASE_URL must not target localhost / loopback in production builds.',
    };
  }

  // Normalize: drop trailing slash for consistency with fetch paths.
  const normalized = raw.trim().replace(/\/+$/, '');
  return { ok: true, normalized };
}
