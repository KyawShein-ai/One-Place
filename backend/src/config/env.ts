import { config } from 'dotenv';
import fs from 'fs';
import { z } from 'zod';
import path from 'path';
import { assertProductionStorageSafety } from '../modules/storage/assert-production-storage';
import { assertSocketIoDeploymentSafety } from '../modules/chat/assert-socket-deployment';
import { assertProductionAdminCors } from '../modules/auth/assert-admin-cors';

config({ quiet: true });

const optionalSecret = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  return trimmed.length === 0 ? undefined : trimmed;
}, z.string().min(1).optional());

function boolEnv(defaultValue: boolean) {
  return z
    .preprocess((value) => {
      if (value === undefined || value === '') return defaultValue;
      return String(value).toLowerCase() === 'true';
    }, z.boolean())
    .default(defaultValue);
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/one-place'),
  JWT_ACCESS_SECRET: z.string().min(32).default('development-secret-change-before-production-12345'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
  OTP_RATE_LIMIT_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
  OTP_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
  ACCOUNT_INACTIVITY_DAYS: z.coerce.number().int().min(7).max(365).default(30),
  ACCOUNT_INACTIVITY_JOB_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  REGISTRATION_OTP_EXPIRES_MINUTES: z.coerce.number().int().min(5).max(15).default(5),
  REGISTRATION_OTP_RESEND_SECONDS: z.coerce.number().int().min(30).max(300).default(60),
  REGISTRATION_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  RESET_OTP_EXPIRES_MINUTES: z.coerce.number().int().min(5).max(15).default(5),
  RESET_OTP_RESEND_SECONDS: z.coerce.number().int().min(30).max(300).default(60),
  RESET_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  RESET_SESSION_EXPIRES_MINUTES: z.coerce.number().int().min(5).max(30).default(10),
  EMAIL_USER: z.string().email().optional(),
  EMAIL_APP_PASSWORD: z.string().min(8).optional(),
  CORS_ORIGIN: z.string().default('*'),
  PUBLIC_BASE_URL: z.string().url().optional(),
  LOG_LEVEL: z.enum(['info', 'warn', 'error']).default('info'),
  OCR_PROVIDER: z.enum(['mock', 'tesseract']).default('mock'),
  OCR_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.7),

  // Week 3 — AI (Kimi / TokenRouter remains optional last)
  AI_BASE_URL: z.string().url().default('https://api.tokenrouter.com/v1'),
  AI_API_KEY: optionalSecret,
  AI_MODEL: z.string().default('kimi-k3-free'),
  AI_MATCH_THRESHOLD: z.coerce.number().min(0).max(1).default(0.72),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(60_000),
  AI_CACHE_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  AI_KIMI_ENABLED: boolEnv(false),
  AI_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  AI_PARALLEL_FALLBACK: boolEnv(false),

  GEMINI_API_KEY: optionalSecret,
  GEMINI_MODEL: z.string().default('gemini-1.5-flash'),
  GEMINI_BASE_URL: z.string().url().default('https://generativelanguage.googleapis.com/v1beta'),

  DEEPSEEK_PRO_API_KEY: optionalSecret,
  DEEPSEEK_PRO_BASE_URL: z.string().url().default('https://router.bynara.id/v1'),
  DEEPSEEK_PRO_MODEL: z.string().default('deepseek-v4-pro-free'),

  DEEPSEEK_FLASH_API_KEY: optionalSecret,
  DEEPSEEK_FLASH_BASE_URL: z.string().url().default('https://api.b.ai/v1/chat/completions'),
  DEEPSEEK_FLASH_MODEL: z.string().default('deepseek-v4-flash'),

  DOTS_API_KEY: optionalSecret,
  DOTS_BASE_URL: z.string().url().default('https://zenmux.ai/api/v1/chat/completions'),
  DOTS_MODEL: z.string().default('dots-studio/dots3-note-prev'),

  // Week 3 — Firebase / FCM
  FIREBASE_CREDENTIALS_PATH: z.string().default('./secrets/firebase-adminsdk.json'),
  FCM_ENABLED: z
    .preprocess((v) => {
      if (v === undefined || v === '') return true;
      return String(v).toLowerCase() !== 'false';
    }, z.boolean())
    .default(true),

  // Week 3 — Alerts / queue
  ALERT_MAX_PER_USER: z.coerce.number().int().min(1).max(50).default(20),
  WATCH_MAX_PER_USER: z.coerce.number().int().min(1).max(100).default(20),
  ALERT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(20),
  ALERT_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
  QUEUE_POLL_INTERVAL_MS: z.coerce.number().int().min(500).max(60_000).default(2000),
  QUEUE_BATCH_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  QUEUE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  QUEUE_LOCK_TIMEOUT_MS: z.coerce.number().int().min(10_000).max(1_800_000).default(300_000),
  QUEUE_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
  MATCH_CANDIDATE_LIMIT: z.coerce.number().int().min(10).max(500).default(100),
  WEEK3_FILTER_DIAGNOSTICS: z
    .preprocess((v) => String(v ?? 'false').toLowerCase() === 'true', z.boolean())
    .default(false),

  // Checkout / platform payments. Only a mock provider exists today.
  // Production default is false: boot is allowed, charges fail closed.
  // true is a staging-only escape hatch and is never a live acquirer.
  ALLOW_MOCK_PAYMENTS: z
    .preprocess((v) => String(v ?? 'false').toLowerCase() === 'true', z.boolean())
    .default(false),

  // Upload durability — see modules/storage/STORAGE.md
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_ALLOW_EPHEMERAL_LOCAL: boolEnv(false),
  STORAGE_S3_BUCKET: optionalSecret,
  STORAGE_S3_REGION: optionalSecret,
  STORAGE_S3_ACCESS_KEY_ID: optionalSecret,
  STORAGE_S3_SECRET_ACCESS_KEY: optionalSecret,
  STORAGE_S3_ENDPOINT: optionalSecret,
  STORAGE_S3_FORCE_PATH_STYLE: boolEnv(false),
  STORAGE_S3_KEY_PREFIX: optionalSecret,

  // Socket.IO: production must stay single-instance until a shared adapter exists.
  SOCKET_IO_DEPLOYMENT_MODE: z.enum(['single', 'multi']).default('single'),

  // Graceful shutdown hard deadline (ms).
  SHUTDOWN_DEADLINE_MS: z.coerce.number().int().min(5_000).max(60_000).default(15_000),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const details = parsedEnv.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(', ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = {
  ...parsedEnv.data,
  FIREBASE_CREDENTIALS_PATH: path.resolve(process.cwd(), parsedEnv.data.FIREBASE_CREDENTIALS_PATH),
};

export type ProductionSafetyConfig = {
  NODE_ENV: 'development' | 'test' | 'production';
  JWT_ACCESS_SECRET: string;
  MONGO_URI: string;
  CORS_ORIGIN: string;
  EMAIL_USER?: string;
  EMAIL_APP_PASSWORD?: string;
  OCR_PROVIDER: 'mock' | 'tesseract';
  AI_API_KEY?: string;
  AI_KIMI_ENABLED?: boolean;
  GEMINI_API_KEY?: string;
  DEEPSEEK_PRO_API_KEY?: string;
  DEEPSEEK_FLASH_API_KEY?: string;
  DOTS_API_KEY?: string;
  FCM_ENABLED: boolean;
  FIREBASE_CREDENTIALS_PATH: string;
  ALLOW_MOCK_PAYMENTS: boolean;
  STORAGE_DRIVER: 'local' | 's3';
  STORAGE_ALLOW_EPHEMERAL_LOCAL: boolean;
  STORAGE_S3_BUCKET?: string;
  STORAGE_S3_REGION?: string;
  STORAGE_S3_ACCESS_KEY_ID?: string;
  STORAGE_S3_SECRET_ACCESS_KEY?: string;
  SOCKET_IO_DEPLOYMENT_MODE: 'single' | 'multi';
  PUBLIC_BASE_URL?: string;
};

export function hasConfiguredMatchingProvider(config: {
  GEMINI_API_KEY?: string;
  DEEPSEEK_PRO_API_KEY?: string;
  DEEPSEEK_FLASH_API_KEY?: string;
  DOTS_API_KEY?: string;
  AI_API_KEY?: string;
  AI_KIMI_ENABLED?: boolean;
}): boolean {
  if (config.GEMINI_API_KEY) return true;
  if (config.DEEPSEEK_PRO_API_KEY) return true;
  if (config.DEEPSEEK_FLASH_API_KEY) return true;
  if (config.DOTS_API_KEY) return true;
  if (config.AI_KIMI_ENABLED && config.AI_API_KEY) return true;
  return false;
}

export function assertProductionSafety(config: ProductionSafetyConfig): void {
  if (config.NODE_ENV !== 'production') {
    return;
  }

  if (config.JWT_ACCESS_SECRET === 'development-secret-change-before-production-12345') {
    throw new Error('JWT_ACCESS_SECRET must be overridden in production.');
  }

  if (config.MONGO_URI === 'mongodb://127.0.0.1:27017/one-place') {
    throw new Error('MONGO_URI must be overridden in production.');
  }

  if (config.CORS_ORIGIN === '*') {
    throw new Error('CORS_ORIGIN wildcard is not allowed in production.');
  }

  assertProductionAdminCors(config);

  if (!config.EMAIL_USER || !config.EMAIL_APP_PASSWORD) {
    throw new Error('EMAIL_USER and EMAIL_APP_PASSWORD must be configured in production.');
  }

  if (config.OCR_PROVIDER === 'mock') {
    throw new Error('OCR_PROVIDER=mock is not allowed in production. Set OCR_PROVIDER=tesseract.');
  }

  if (!hasConfiguredMatchingProvider(config)) {
    throw new Error(
      'At least one AI matching provider must be configured in production (Gemini, DeepSeek Pro, DeepSeek Flash, Dots, or enabled Kimi).',
    );
  }

  if (config.FCM_ENABLED && !fs.existsSync(config.FIREBASE_CREDENTIALS_PATH)) {
    throw new Error('Firebase Admin credentials must be configured when FCM is enabled.');
  }

  if (config.ALLOW_MOCK_PAYMENTS) {
    throw new Error(
      'ALLOW_MOCK_PAYMENTS=true is not allowed in production. Use a non-production environment for simulated payments.',
    );
  }

  assertProductionStorageSafety(config);
  assertSocketIoDeploymentSafety(config);
}

assertProductionSafety(env);
