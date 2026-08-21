import { describe, expect, it } from 'vitest';
import { assertProductionSafety, type ProductionSafetyConfig } from '../src/config/env';

function productionConfig(
  overrides: Partial<ProductionSafetyConfig> = {},
): ProductionSafetyConfig {
  return {
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: 'production-secret-at-least-32-characters-long',
    MONGO_URI: 'mongodb://prod.example.internal:27017/one-place',
    CORS_ORIGIN: 'https://oneplace.example',
    EMAIL_USER: 'ops@oneplace.example',
    EMAIL_APP_PASSWORD: 'app-password-value',
    OCR_PROVIDER: 'tesseract',
    AI_API_KEY: undefined,
    AI_KIMI_ENABLED: false,
    GEMINI_API_KEY: undefined,
    DEEPSEEK_PRO_API_KEY: 'test-deepseek-pro-key',
    DEEPSEEK_FLASH_API_KEY: undefined,
    DOTS_API_KEY: undefined,
    FCM_ENABLED: false,
    FIREBASE_CREDENTIALS_PATH: '/tmp/missing-firebase.json',
    ALLOW_MOCK_PAYMENTS: false,
    STORAGE_DRIVER: 'local',
    STORAGE_ALLOW_EPHEMERAL_LOCAL: true,
    SOCKET_IO_DEPLOYMENT_MODE: 'single',
    PUBLIC_BASE_URL: 'https://api.oneplace.example',
    ...overrides,
  };
}

describe('assertProductionSafety', () => {
  it('allows development without extra checks', () => {
    expect(() =>
      assertProductionSafety(productionConfig({ NODE_ENV: 'development', ALLOW_MOCK_PAYMENTS: false })),
    ).not.toThrow();
  });

  it('allows production boot when mock payments are disabled', () => {
    expect(() => assertProductionSafety(productionConfig({ ALLOW_MOCK_PAYMENTS: false }))).not.toThrow();
  });

  it('rejects production local storage without ephemeral opt-in', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          STORAGE_DRIVER: 'local',
          STORAGE_ALLOW_EPHEMERAL_LOCAL: false,
        }),
      ),
    ).toThrow(/STORAGE_DRIVER=local/);
  });

  it('rejects production boot when mock payments are enabled', () => {
    expect(() => assertProductionSafety(productionConfig({ ALLOW_MOCK_PAYMENTS: true }))).toThrow(
      /ALLOW_MOCK_PAYMENTS/,
    );
  });

  it('rejects production boot when no matching provider is configured', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          DEEPSEEK_PRO_API_KEY: undefined,
          DEEPSEEK_FLASH_API_KEY: undefined,
          DOTS_API_KEY: undefined,
          GEMINI_API_KEY: undefined,
          AI_API_KEY: undefined,
          AI_KIMI_ENABLED: false,
        }),
      ),
    ).toThrow(/At least one AI matching provider/);
  });

  it('allows production boot with DeepSeek only and no Gemini or Kimi key', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          GEMINI_API_KEY: undefined,
          AI_API_KEY: undefined,
          AI_KIMI_ENABLED: false,
          DEEPSEEK_PRO_API_KEY: 'present',
        }),
      ),
    ).not.toThrow();
  });

  it('still rejects default JWT secret in production', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          JWT_ACCESS_SECRET: 'development-secret-change-before-production-12345',
        }),
      ),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects http CORS origins in production (admin cookie deploy safety)', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          CORS_ORIGIN: 'http://admin.example.com',
        }),
      ),
    ).toThrow(/https:\/\//);
  });

  it('rejects SOCKET_IO_DEPLOYMENT_MODE=multi in production', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          SOCKET_IO_DEPLOYMENT_MODE: 'multi',
        }),
      ),
    ).toThrow(/SOCKET_IO_DEPLOYMENT_MODE=multi/);
  });

  it('requires PUBLIC_BASE_URL https in production', () => {
    expect(() =>
      assertProductionSafety(
        productionConfig({
          PUBLIC_BASE_URL: undefined,
        }),
      ),
    ).toThrow(/PUBLIC_BASE_URL/);

    expect(() =>
      assertProductionSafety(
        productionConfig({
          PUBLIC_BASE_URL: 'http://api.example.com',
        }),
      ),
    ).toThrow(/https:\/\//);

    expect(() =>
      assertProductionSafety(
        productionConfig({
          PUBLIC_BASE_URL: 'https://127.0.0.1:5000',
        }),
      ),
    ).toThrow(/localhost|loopback/i);
  });
});
