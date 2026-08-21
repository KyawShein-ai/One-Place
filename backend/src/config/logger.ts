import { env } from './env';

type LogMeta = Record<string, unknown>;

const levelPriority: Record<'info' | 'warn' | 'error', number> = {
  info: 1,
  warn: 2,
  error: 3,
};

function shouldLog(level: 'info' | 'warn' | 'error'): boolean {
  return levelPriority[level] >= levelPriority[env.LOG_LEVEL];
}

const SENSITIVE_LOG_KEYS = new Set([
  'password',
  'passwordhash',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'cookies',
  'token',
  'otp',
  'apikey',
  'apisecret',
  'clientsecret',
  'secret',
  'emailapppassword',
  'email_app_password',
  'cardnumber',
  'pan',
  'cvv',
  'cvc',
  'cvv2',
  'cvc2',
  'confirmationcode',
  'bearer',
  'jwt',
  'privatekey',
  'private_key',
]);

function normalizeLogKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

function isSensitiveKey(key: string): boolean {
  const normalized = normalizeLogKey(key);
  if (SENSITIVE_LOG_KEYS.has(normalized)) {
    return true;
  }
  // Catch common compound names (e.g. resetToken, api_key, mailPassword).
  if (
    normalized.includes('password') ||
    normalized.includes('secret') ||
    normalized.includes('apikey') ||
    normalized.endsWith('token') ||
    normalized.includes('authorization')
  ) {
    return true;
  }
  return false;
}

export function redactSensitiveLogMeta(value: unknown, depth = 0): unknown {
  if (value == null || depth > 8) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveLogMeta(item, depth + 1));
  }
  if (typeof value !== 'object') {
    return value;
  }

  const out: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isSensitiveKey(key)
      ? '[redacted]'
      : redactSensitiveLogMeta(nested, depth + 1);
  }
  return out;
}

function log(level: 'info' | 'warn' | 'error', message: string, meta?: LogMeta): void {
  if (!shouldLog(level)) {
    return;
  }

  const payload = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...(meta ? { meta: redactSensitiveLogMeta(meta) as LogMeta } : {}),
  };

  if (level === 'error') {
    console.error(JSON.stringify(payload));
    return;
  }

  if (level === 'warn') {
    console.warn(JSON.stringify(payload));
    return;
  }

  console.info(JSON.stringify(payload));
}

export const logger = {
  info: (message: string, meta?: LogMeta) => log('info', message, meta),
  warn: (message: string, meta?: LogMeta) => log('warn', message, meta),
  error: (message: string, meta?: LogMeta) => log('error', message, meta),
};
