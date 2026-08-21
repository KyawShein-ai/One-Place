/**
 * Production hardening for Admin Option B (cross-origin httpOnly cookies + CSRF).
 * Does not change cookie/CSRF implementation — validates deploy configuration only.
 */
export type AdminCorsSafetyConfig = {
  NODE_ENV: 'development' | 'test' | 'production';
  CORS_ORIGIN: string;
  PUBLIC_BASE_URL?: string;
};

function assertHttpsAbsoluteOrigin(label: string, value: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} must be an absolute URL (got "${value}").`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} must use https:// in production (got "${value}").`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost')
  ) {
    throw new Error(`${label} must not target localhost/loopback in production (got "${value}").`);
  }
}

export function assertProductionAdminCors(config: AdminCorsSafetyConfig): void {
  if (config.NODE_ENV !== 'production') {
    return;
  }

  if (config.CORS_ORIGIN === '*') {
    throw new Error('CORS_ORIGIN wildcard is not allowed in production.');
  }

  const origins = config.CORS_ORIGIN.split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('CORS_ORIGIN must list at least one exact Admin SPA origin in production.');
  }

  for (const origin of origins) {
    assertHttpsAbsoluteOrigin('CORS_ORIGIN entry', origin);
  }

  if (config.PUBLIC_BASE_URL) {
    assertHttpsAbsoluteOrigin('PUBLIC_BASE_URL', config.PUBLIC_BASE_URL);
  } else {
    throw new Error(
      'PUBLIC_BASE_URL is required in production (https://api.<YOUR_DOMAIN> with no trailing slash). ' +
        'It is used for absolute upload URLs behind reverse proxies and custom domains.',
    );
  }
}
