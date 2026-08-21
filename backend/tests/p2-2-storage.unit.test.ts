import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertProductionSafety, type ProductionSafetyConfig } from '../src/config/env';
import { assertProductionStorageSafety } from '../src/modules/storage/assert-production-storage';
import { LocalDiskStorage } from '../src/modules/storage/local-disk.storage';
import {
  buildPrivateObjectKey,
  buildPublicObjectKey,
  isPrivateStorageKey,
  keyToUploadPath,
  uploadPathToKey,
} from '../src/modules/storage/storage-keys';
import { createCheckoutPaymentProvider } from '../src/modules/payments/providers/create-payment-provider';
import { UnavailablePaymentProvider } from '../src/modules/payments/providers/unavailable-payment.provider';
import { MockPaymentProvider } from '../src/modules/payments/providers/mock-payment.provider';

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
    STORAGE_DRIVER: 's3',
    STORAGE_ALLOW_EPHEMERAL_LOCAL: false,
    STORAGE_S3_BUCKET: 'one-place-uploads',
    STORAGE_S3_REGION: 'auto',
    STORAGE_S3_ACCESS_KEY_ID: 'test-access',
    STORAGE_S3_SECRET_ACCESS_KEY: 'test-secret',
    SOCKET_IO_DEPLOYMENT_MODE: 'single',
    PUBLIC_BASE_URL: 'https://api.oneplace.example',
    ...overrides,
  };
}

describe('P2-2 storage keys', () => {
  it('preserves /uploads path compatibility', () => {
    const publicKey = buildPublicObjectKey('photo.jpg', new Date('2026-08-01T00:00:00Z'));
    expect(publicKey.startsWith('2026-08/')).toBe(true);
    expect(isPrivateStorageKey(publicKey)).toBe(false);
    expect(keyToUploadPath(publicKey)).toBe(`/uploads/${publicKey}`);
    expect(uploadPathToKey(`/uploads/${publicKey}`)).toBe(publicKey);

    const privateKey = buildPrivateObjectKey('u1', 'nrc.png', new Date('2026-08-01T00:00:00Z'));
    expect(privateKey.startsWith('private/u1/2026-08/')).toBe(true);
    expect(isPrivateStorageKey(privateKey)).toBe(true);
    expect(keyToUploadPath(privateKey)).toBe(`/uploads/${privateKey}`);
  });
});

describe('P2-2 local disk storage', () => {
  const tmpRoots: string[] = [];

  afterEach(() => {
    for (const root of tmpRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('puts and gets public and private objects', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'op-storage-'));
    tmpRoots.push(root);
    const storage = new LocalDiskStorage(root);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9, ...Buffer.alloc(600)]);

    await storage.putObject('2026-08/a.jpg', jpeg, 'image/jpeg');
    await storage.putObject('private/u1/2026-08/nrc.jpg', jpeg, 'image/jpeg');

    expect(await storage.exists('2026-08/a.jpg')).toBe(true);
    expect(await storage.getObject('2026-08/a.jpg')).toEqual(jpeg);
    expect(await storage.getObject('private/u1/2026-08/nrc.jpg')).toEqual(jpeg);

    const abs = storage.resolveLocalAbsolutePath('private/u1/2026-08/nrc.jpg');
    expect(abs).toBeTruthy();
    expect(fs.existsSync(abs!)).toBe(true);
  });
});

describe('P2-2 production storage safety', () => {
  it('rejects silent local disk in production', () => {
    expect(() =>
      assertProductionStorageSafety({
        NODE_ENV: 'production',
        STORAGE_DRIVER: 'local',
        STORAGE_ALLOW_EPHEMERAL_LOCAL: false,
      }),
    ).toThrow(/STORAGE_DRIVER=local/);

    expect(() =>
      assertProductionSafety(
        productionConfig({
          STORAGE_DRIVER: 'local',
          STORAGE_ALLOW_EPHEMERAL_LOCAL: false,
          STORAGE_S3_BUCKET: undefined,
          STORAGE_S3_REGION: undefined,
          STORAGE_S3_ACCESS_KEY_ID: undefined,
          STORAGE_S3_SECRET_ACCESS_KEY: undefined,
        }),
      ),
    ).toThrow(/STORAGE_DRIVER=local/);
  });

  it('allows local disk only with explicit ephemeral opt-in', () => {
    expect(() =>
      assertProductionStorageSafety({
        NODE_ENV: 'production',
        STORAGE_DRIVER: 'local',
        STORAGE_ALLOW_EPHEMERAL_LOCAL: true,
      }),
    ).not.toThrow();
  });

  it('requires S3 credentials when STORAGE_DRIVER=s3', () => {
    expect(() =>
      assertProductionStorageSafety({
        NODE_ENV: 'production',
        STORAGE_DRIVER: 's3',
        STORAGE_ALLOW_EPHEMERAL_LOCAL: false,
      }),
    ).toThrow(/STORAGE_S3_BUCKET/);

    expect(() => assertProductionSafety(productionConfig())).not.toThrow();
  });
});

describe('P2-2-03 payment fail-closed verification', () => {
  it('keeps UnavailablePaymentProvider in production', () => {
    expect(
      createCheckoutPaymentProvider({
        NODE_ENV: 'production',
        ALLOW_MOCK_PAYMENTS: false,
      }),
    ).toBeInstanceOf(UnavailablePaymentProvider);

    expect(
      createCheckoutPaymentProvider({
        NODE_ENV: 'production',
        ALLOW_MOCK_PAYMENTS: true,
      }),
    ).toBeInstanceOf(UnavailablePaymentProvider);
  });

  it('keeps mock provider in non-production', () => {
    expect(
      createCheckoutPaymentProvider({
        NODE_ENV: 'development',
        ALLOW_MOCK_PAYMENTS: false,
      }),
    ).toBeInstanceOf(MockPaymentProvider);
  });

  it('still rejects ALLOW_MOCK_PAYMENTS at production boot', () => {
    expect(() =>
      assertProductionSafety(productionConfig({ ALLOW_MOCK_PAYMENTS: true })),
    ).toThrow(/ALLOW_MOCK_PAYMENTS/);
  });
});
