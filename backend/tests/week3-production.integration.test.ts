import mongoose, { Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { AiMatchCacheModel } from '../src/modules/ai/ai-cache.model';
import { AiMatchingService } from '../src/modules/ai/ai-matching.service';
import { resetAiProviderHealth } from '../src/modules/ai/providers/ai-provider-health';
import { BuyerAlertModel } from '../src/modules/alerts/alert.model';
import { AlertRepository } from '../src/modules/alerts/alert.repository';
import { AlertService } from '../src/modules/alerts/alert.service';
import { CategoryModel } from '../src/modules/categories/category.model';
import { AlertReplayService } from '../src/modules/matching/alert-replay.service';
import { MatchingEngine } from '../src/modules/matching/matching.engine';
import { DeviceTokenModel } from '../src/modules/notifications/device-token.model';
import { DeviceTokenRepository } from '../src/modules/notifications/device-token.repository';
import {
  FcmService,
  type PushPayload,
  type PushSendResult,
  tokenFingerprint,
} from '../src/modules/notifications/fcm.service';
import { NotificationReceiptModel } from '../src/modules/notifications/notification-receipt.model';
import { NotificationService } from '../src/modules/notifications/notification.service';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import { ProductService } from '../src/modules/products/product.service';
import { QueueJobModel } from '../src/modules/queue/job.model';
import { QueueRepository, pushDedupeKey } from '../src/modules/queue/queue.repository';
import { QueueWorker } from '../src/modules/queue/queue.worker';
import '../src/modules/users/user.model';

const sellerId = new Types.ObjectId();
const buyerId = new Types.ObjectId();
const otherBuyerId = new Types.ObjectId();
const near = { type: 'Point' as const, coordinates: [95.0617, 22.193] as [number, number] };
const outsideOneKm = {
  type: 'Point' as const,
  coordinates: [95.0817, 22.193] as [number, number],
};

let replSet: MongoMemoryReplSet;

async function createProduct(overrides: Record<string, unknown> = {}) {
  return ProductModel.create({
    title: 'iPhone 15 Pro',
    description: 'Genuine iPhone 15 Pro in excellent condition',
    price: 2_500_000,
    category: 'electronics',
    condition: 'used',
    images: [],
    sellerId,
    location: near,
    tags: [],
    ...overrides,
  });
}

async function createAlert(overrides: Record<string, unknown> = {}) {
  const suffix = new Types.ObjectId().toString();
  return BuyerAlertModel.create({
    userId: buyerId,
    name: `iPhone alert ${suffix}`,
    query: 'iPhone 15 Pro',
    queryNormalized: `iphone 15 pro ${suffix}`,
    category: 'electronics',
    minPrice: 0,
    maxPrice: 3_000_000,
    location: near,
    maxDistanceMeters: 1000,
    isActive: true,
    notifyEnabled: true,
    ...overrides,
  });
}

function fakeAi(result: { matched: boolean; score: number; reason?: string }) {
  return {
    match: vi.fn().mockResolvedValue({
      ...result,
      reason: result.reason ?? 'test result',
      cached: false,
    }),
  } as unknown as AiMatchingService;
}

describe('Week 3 production integration', () => {
  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
    await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).createIndexes()));
  }, 120_000);

  afterEach(async () => {
    await Promise.all(
      Object.values(mongoose.connection.collections).map((collection) =>
        collection.deleteMany({}),
      ),
    );
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet.stop();
  });

  it('filters category, price, and exact per-alert radius in Mongo before AI', async () => {
    const product = await createProduct();
    const eligible = await createAlert();
    await createAlert({ category: 'vehicles' });
    await createAlert({ maxPrice: 2_000_000 });
    await createAlert({ location: outsideOneKm });

    const ai = fakeAi({ matched: true, score: 0.95 });
    const engine = new MatchingEngine(new AlertRepository(), ai, new QueueRepository());
    const result = await engine.matchProduct(String(product._id));

    expect(result.candidates).toBe(1);
    expect(result.matched).toBe(1);
    expect(vi.mocked(ai.match)).toHaveBeenCalledTimes(1);
    const receipt = await NotificationReceiptModel.findOne({
      alertId: eligible._id,
      productId: product._id,
    });
    expect(receipt).not.toBeNull();
  });

  it('rejects semantic mismatch without creating a receipt or push job', async () => {
    const product = await createProduct();
    await createAlert();
    const ai = fakeAi({ matched: false, score: 0.2 });
    const result = await new MatchingEngine(
      new AlertRepository(),
      ai,
      new QueueRepository(),
    ).matchProduct(String(product._id));

    expect(result).toMatchObject({ candidates: 1, matched: 0, queued: 0 });
    expect(await NotificationReceiptModel.countDocuments()).toBe(0);
    expect(await QueueJobModel.countDocuments({ type: 'SEND_PUSH' })).toBe(0);
  });

  it('keeps the product and leaves no partial match when AI fails', async () => {
    const product = await createProduct();
    await createAlert();
    const ai = {
      match: vi.fn().mockRejectedValue(new Error('AI timeout')),
    } as unknown as AiMatchingService;

    await expect(
      new MatchingEngine(new AlertRepository(), ai, new QueueRepository()).matchProduct(
        String(product._id),
      ),
    ).rejects.toThrow('AI timeout');
    expect(await ProductModel.exists({ _id: product._id })).not.toBeNull();
    expect(await NotificationReceiptModel.countDocuments()).toBe(0);
    expect(await QueueJobModel.countDocuments({ type: 'SEND_PUSH' })).toBe(0);
  });

  it.each([
    {
      name: 'HTTP error',
      response: () => new Response('temporary failure', { status: 503 }),
      expected: 'AI HTTP 503',
    },
    {
      name: 'malformed response',
      response: () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: '{"matched":"yes"}' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      expected: 'matched must be a boolean',
    },
  ])('propagates configured AI $name so the queue can retry', async ({ response, expected }) => {
    const snapshot = {
      key: env.AI_API_KEY,
      kimi: env.AI_KIMI_ENABLED,
      gemini: env.GEMINI_API_KEY,
      pro: env.DEEPSEEK_PRO_API_KEY,
      flash: env.DEEPSEEK_FLASH_API_KEY,
      dots: env.DOTS_API_KEY,
    };
    env.GEMINI_API_KEY = undefined;
    env.DEEPSEEK_PRO_API_KEY = undefined;
    env.DEEPSEEK_FLASH_API_KEY = undefined;
    env.DOTS_API_KEY = undefined;
    env.AI_KIMI_ENABLED = true;
    env.AI_API_KEY = 'integration-test-key';
    resetAiProviderHealth();
    const fetchMock = vi.fn().mockResolvedValue(response()) as unknown as typeof fetch;
    try {
      await expect(
        new AiMatchingService(fetchMock, true).match({
          productTitle: `Unique ${new Types.ObjectId()}`,
          productDescription: 'A unique product description for provider failure testing',
          productCategory: 'electronics',
          productPrice: 100,
          alertQuery: 'provider failure test',
          alertCategory: 'electronics',
        }),
      ).rejects.toThrow(expected);
      expect(await AiMatchCacheModel.countDocuments()).toBe(0);
    } finally {
      env.AI_API_KEY = snapshot.key;
      env.AI_KIMI_ENABLED = snapshot.kimi;
      env.GEMINI_API_KEY = snapshot.gemini;
      env.DEEPSEEK_PRO_API_KEY = snapshot.pro;
      env.DEEPSEEK_FLASH_API_KEY = snapshot.flash;
      env.DOTS_API_KEY = snapshot.dots;
      resetAiProviderHealth();
    }
  });

  it('aborts a configured AI timeout instead of caching a heuristic fallback', async () => {
    const snapshot = {
      key: env.AI_API_KEY,
      kimi: env.AI_KIMI_ENABLED,
      timeout: env.AI_PROVIDER_TIMEOUT_MS,
      gemini: env.GEMINI_API_KEY,
      pro: env.DEEPSEEK_PRO_API_KEY,
      flash: env.DEEPSEEK_FLASH_API_KEY,
      dots: env.DOTS_API_KEY,
    };
    env.GEMINI_API_KEY = undefined;
    env.DEEPSEEK_PRO_API_KEY = undefined;
    env.DEEPSEEK_FLASH_API_KEY = undefined;
    env.DOTS_API_KEY = undefined;
    env.AI_KIMI_ENABLED = true;
    env.AI_API_KEY = 'integration-test-key';
    env.AI_PROVIDER_TIMEOUT_MS = 50;
    resetAiProviderHealth();
    const fetchMock = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
      ) as unknown as typeof fetch;
    try {
      await expect(
        new AiMatchingService(fetchMock, true).match({
          productTitle: `Timeout ${new Types.ObjectId()}`,
          productDescription: 'A unique product description for timeout testing',
          productCategory: 'electronics',
          productPrice: 100,
          alertQuery: 'timeout test',
          alertCategory: 'electronics',
        }),
      ).rejects.toMatchObject({ code: 'TIMEOUT' });
      expect(await AiMatchCacheModel.countDocuments()).toBe(0);
    } finally {
      env.AI_API_KEY = snapshot.key;
      env.AI_KIMI_ENABLED = snapshot.kimi;
      env.AI_PROVIDER_TIMEOUT_MS = snapshot.timeout;
      env.GEMINI_API_KEY = snapshot.gemini;
      env.DEEPSEEK_PRO_API_KEY = snapshot.pro;
      env.DEEPSEEK_FLASH_API_KEY = snapshot.flash;
      env.DOTS_API_KEY = snapshot.dots;
      resetAiProviderHealth();
    }
  });

  it('makes duplicate matching one receipt, one push job, and one count increment', async () => {
    const product = await createProduct();
    const alert = await createAlert();
    const engine = new MatchingEngine(
      new AlertRepository(),
      fakeAi({ matched: true, score: 0.95 }),
      new QueueRepository(),
    );

    await engine.matchProduct(String(product._id));
    await engine.matchProduct(String(product._id));

    expect(
      await NotificationReceiptModel.countDocuments({
        dedupeKey: pushDedupeKey(String(alert._id), String(product._id)),
      }),
    ).toBe(1);
    expect(await QueueJobModel.countDocuments({ type: 'SEND_PUSH' })).toBe(1);
    expect((await BuyerAlertModel.findById(alert._id).lean())?.matchCount).toBe(1);
  });

  it('supports alert-before-product through a durable product outbox job', async () => {
    await CategoryModel.create({ name: 'Electronics', slug: 'electronics' });
    const alert = await createAlert();
    const service = new ProductService(new ProductRepository());
    const created = await service.createProduct(String(sellerId), {
      title: 'iPhone 15 Pro',
      description: 'Genuine iPhone 15 Pro in excellent condition',
      price: 2_500_000,
      category: 'electronics',
      condition: 'used',
      quantity: 1,
      location: { longitude: near.coordinates[0], latitude: near.coordinates[1] },
    });

    expect(created.id).toMatch(/^[a-f\d]{24}$/);
    expect(
      await QueueJobModel.exists({
        type: 'MATCH_PRODUCT',
        'payload.productId': created.id,
      }),
    ).not.toBeNull();
    expect(await BuyerAlertModel.exists({ _id: alert._id })).not.toBeNull();
  });

  it('supports product-before-alert through MATCH_ALERT and targeted product jobs', async () => {
    await CategoryModel.create({ name: 'Electronics', slug: 'electronics' });
    const product = await createProduct();
    const alertService = new AlertService(new AlertRepository());
    const alert = await alertService.createAlert(String(buyerId), {
      name: 'Existing iPhone',
      query: 'iPhone 15 Pro',
      category: 'electronics',
      maxPrice: 3_000_000,
      location: { longitude: near.coordinates[0], latitude: near.coordinates[1] },
      maxDistanceMeters: 1000,
    });

    expect(await QueueJobModel.exists({ type: 'MATCH_ALERT', 'payload.alertId': alert.id }))
      .not.toBeNull();
    await new AlertReplayService().matchExistingProducts(alert.id);
    expect(
      await QueueJobModel.exists({
        type: 'MATCH_PRODUCT',
        'payload.productId': String(product._id),
        'payload.alertId': alert.id,
      }),
    ).not.toBeNull();
  });

  it('creates one receipt and SEND_PUSH when a new alert matches an existing product', async () => {
    await CategoryModel.create({ name: 'Electronics', slug: 'electronics' });
    const product = await createProduct();
    const alertService = new AlertService(new AlertRepository());
    const alert = await alertService.createAlert(String(buyerId), {
      name: 'Want iPhone',
      query: 'iPhone 15 Pro',
      category: 'electronics',
      maxPrice: 3_000_000,
      location: { longitude: near.coordinates[0], latitude: near.coordinates[1] },
      maxDistanceMeters: 1000,
    });

    expect(await QueueJobModel.exists({ type: 'MATCH_ALERT', 'payload.alertId': alert.id })).not.toBeNull();
    await new AlertReplayService().matchExistingProducts(alert.id);

    const engine = new MatchingEngine(
      new AlertRepository(),
      fakeAi({ matched: true, score: 0.95 }),
      new QueueRepository(),
    );
    await engine.matchProduct(String(product._id), alert.id);

    expect(
      await NotificationReceiptModel.countDocuments({
        dedupeKey: pushDedupeKey(alert.id, String(product._id)),
      }),
    ).toBe(1);
    expect(await QueueJobModel.countDocuments({ type: 'SEND_PUSH' })).toBe(1);
  });

  it('creates one receipt and SEND_PUSH when a new product matches an existing alert', async () => {
    const alert = await createAlert();
    const product = await createProduct();
    const engine = new MatchingEngine(
      new AlertRepository(),
      fakeAi({ matched: true, score: 0.95 }),
      new QueueRepository(),
    );

    await engine.matchProduct(String(product._id));

    expect(
      await NotificationReceiptModel.countDocuments({
        dedupeKey: pushDedupeKey(String(alert._id), String(product._id)),
      }),
    ).toBe(1);
    expect(await QueueJobModel.countDocuments({ type: 'SEND_PUSH' })).toBe(1);
  });

  it('enforces alert ownership for read, update, and delete service paths', async () => {
    const alert = await createAlert();
    const service = new AlertService(new AlertRepository());

    await expect(service.getAlert(String(otherBuyerId), String(alert._id))).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(
      service.updateAlert(String(otherBuyerId), String(alert._id), { name: 'Not mine' }),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      service.deleteAlert(String(otherBuyerId), String(alert._id)),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(await BuyerAlertModel.exists({ _id: alert._id })).not.toBeNull();
  });

  it('retries with backoff, deduplicates jobs, and recovers stale locks', async () => {
    const repository = new QueueRepository();
    const input = {
      type: 'MATCH_PRODUCT' as const,
      payload: { productId: new Types.ObjectId().toString() },
      dedupeKey: 'retry-dedupe',
      maxAttempts: 3,
    };
    const first = await repository.enqueue(input);
    const duplicate = await repository.enqueue(input);
    expect(String(first?._id)).toBe(String(duplicate?._id));

    const [claimed] = await repository.claimBatch('worker-a', 1);
    const beforeFailure = Date.now();
    expect(
      await repository.markFailed(
        String(claimed._id),
        'worker-a',
        'temporary',
        claimed.maxAttempts,
        claimed.attempts,
      ),
    ).toBe(true);
    const pending = await QueueJobModel.findById(claimed._id).lean();
    expect(pending?.status).toBe('pending');
    expect(pending?.nextAttemptAt.getTime()).toBeGreaterThan(beforeFailure);

    await QueueJobModel.updateOne(
      { _id: claimed._id },
      {
        status: 'processing',
        lockedBy: 'dead-worker',
        lockedAt: new Date(Date.now() - 10_000),
      },
    );
    expect(await repository.recoverStaleLocks(1000)).toBe(1);
    expect((await QueueJobModel.findById(claimed._id).lean())?.status).toBe('pending');
  });

  it('reschedules failed matching jobs until the provider cooldown elapses', async () => {
    const repository = new QueueRepository();
    const job = await repository.enqueue({
      type: 'MATCH_PRODUCT',
      payload: { productId: new Types.ObjectId().toString() },
      dedupeKey: 'cooldown-retry',
      maxAttempts: 5,
    });
    const [claimed] = await repository.claimBatch('worker-a', 1);
    const beforeFailure = Date.now();
    expect(
      await repository.markFailed(
        String(claimed._id),
        'worker-a',
        'AI HTTP 429',
        claimed.maxAttempts,
        claimed.attempts,
        120,
      ),
    ).toBe(true);
    const pending = await QueueJobModel.findById(job?._id).lean();
    expect(pending?.status).toBe('pending');
    expect(pending?.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(beforeFailure + 119_000);
  });

  it('guards completion by lease owner and dead-letters stale max-attempt jobs', async () => {
    const repository = new QueueRepository();
    const job = await repository.enqueue({
      type: 'MATCH_PRODUCT',
      payload: { productId: new Types.ObjectId().toString() },
      dedupeKey: 'lease-owner',
      maxAttempts: 1,
    });
    const [claimed] = await repository.claimBatch('worker-a', 1);
    expect(await repository.markCompleted(String(job?._id), 'worker-b')).toBe(false);

    await QueueJobModel.updateOne(
      { _id: claimed._id },
      { lockedAt: new Date(Date.now() - 10_000) },
    );
    expect(await repository.recoverStaleLocks(1000)).toBe(1);
    expect((await QueueJobModel.findById(claimed._id).lean())?.status).toBe('dead');
  });

  it('retries an AI worker failure and reaches dead state at max attempts', async () => {
    const repository = new QueueRepository();
    const job = await repository.enqueue({
      type: 'MATCH_PRODUCT',
      payload: { productId: new Types.ObjectId().toString() },
      dedupeKey: 'worker-ai-failure',
      maxAttempts: 2,
    });
    const matching = {
      matchProduct: vi.fn().mockRejectedValue(new Error('AI HTTP 503')),
    };
    const worker = new QueueWorker(
      repository,
      matching as unknown as MatchingEngine,
      { matchExistingProducts: vi.fn() } as unknown as AlertReplayService,
      { sendAlertPush: vi.fn() } as unknown as NotificationService,
    );
    const tick = () =>
      (
        worker as unknown as {
          tick(): Promise<void>;
        }
      ).tick();

    await tick();
    expect((await QueueJobModel.findById(job?._id).lean())?.status).toBe('pending');
    await QueueJobModel.updateOne({ _id: job?._id }, { nextAttemptAt: new Date(0) });
    await tick();
    const dead = await QueueJobModel.findById(job?._id).lean();
    expect(dead?.status).toBe('dead');
    expect(dead?.attempts).toBe(2);
    expect(dead?.lastError).toContain('AI HTTP 503');
  });

  it('rotates a token per user/device without disabling another device', async () => {
    const repository = new DeviceTokenRepository();
    await repository.upsertToken({
      userId: String(buyerId),
      token: 'old-token-value',
      platform: 'android',
      deviceId: 'device-a',
    });
    await repository.upsertToken({
      userId: String(buyerId),
      token: 'other-device-token',
      platform: 'android',
      deviceId: 'device-b',
    });
    await repository.upsertToken({
      userId: String(buyerId),
      token: 'new-token-value',
      platform: 'android',
      deviceId: 'device-a',
    });

    expect((await DeviceTokenModel.findOne({ token: 'old-token-value' }).lean())?.isActive)
      .toBe(false);
    expect((await DeviceTokenModel.findOne({ token: 'new-token-value' }).lean())?.isActive)
      .toBe(true);
    expect((await DeviceTokenModel.findOne({ token: 'other-device-token' }).lean())?.isActive)
      .toBe(true);
  });

  it('delivers to valid devices while deactivating a permanently invalid token', async () => {
    const alert = await createAlert();
    const product = await createProduct();
    const dedupeKey = pushDedupeKey(String(alert._id), String(product._id));
    await NotificationReceiptModel.create({
      userId: buyerId,
      alertId: alert._id,
      productId: product._id,
      dedupeKey,
      title: 'Match',
      body: 'Body',
      status: 'queued',
    });
    const tokens = new DeviceTokenRepository();
    await tokens.upsertToken({ userId: String(buyerId), token: 'valid-token-value' });
    await tokens.upsertToken({ userId: String(buyerId), token: 'invalid-token-value' });
    const fcm = {
      send: vi.fn().mockResolvedValue({
        successCount: 1,
        failureCount: 1,
        invalidTokens: ['invalid-token-value'],
        successfulTokens: ['valid-token-value'],
        retryableTokens: [],
        messageIds: ['message-1'],
      } satisfies PushSendResult),
    } as unknown as FcmService;

    await new NotificationService(tokens, fcm).sendAlertPush({
      userId: String(buyerId),
      alertId: String(alert._id),
      productId: String(product._id),
      title: 'Match',
      body: 'Body',
      dedupeKey,
    });

    expect((await NotificationReceiptModel.findOne({ dedupeKey }).lean())?.status).toBe('sent');
    expect(
      (await DeviceTokenModel.findOne({ token: 'invalid-token-value' }).lean())?.isActive,
    ).toBe(false);
  });

  it('retries only the undelivered device after a partial transient FCM failure', async () => {
    const alert = await createAlert();
    const product = await createProduct();
    const dedupeKey = pushDedupeKey(String(alert._id), String(product._id));
    await NotificationReceiptModel.create({
      userId: buyerId,
      alertId: alert._id,
      productId: product._id,
      dedupeKey,
      title: 'Match',
      body: 'Body',
      status: 'queued',
    });
    const tokens = new DeviceTokenRepository();
    await tokens.upsertToken({ userId: String(buyerId), token: 'device-one-token' });
    await tokens.upsertToken({ userId: String(buyerId), token: 'device-two-token' });
    const calls: PushPayload[] = [];
    const fcm = {
      send: vi.fn(async (payload: PushPayload): Promise<PushSendResult> => {
        calls.push(payload);
        if (calls.length === 1) {
          return {
            successCount: 1,
            failureCount: 1,
            invalidTokens: [],
            successfulTokens: ['device-one-token'],
            retryableTokens: ['device-two-token'],
            messageIds: ['message-1'],
          };
        }
        return {
          successCount: 1,
          failureCount: 0,
          invalidTokens: [],
          successfulTokens: ['device-two-token'],
          retryableTokens: [],
          messageIds: ['message-2'],
        };
      }),
    } as unknown as FcmService;
    const service = new NotificationService(tokens, fcm);
    const input = {
      userId: String(buyerId),
      alertId: String(alert._id),
      productId: String(product._id),
      title: 'Match',
      body: 'Body',
      dedupeKey,
    };

    await expect(service.sendAlertPush(input)).rejects.toThrow('retryable failures');
    await service.sendAlertPush(input);

    expect(calls[0].tokens).toEqual(
      expect.arrayContaining(['device-one-token', 'device-two-token']),
    );
    expect(calls[1].tokens).toEqual(['device-two-token']);
    const receipt = await NotificationReceiptModel.findOne({ dedupeKey }).lean();
    expect(receipt?.status).toBe('sent');
    expect(receipt?.deliveredTokenFingerprints).toEqual(
      expect.arrayContaining([
        tokenFingerprint('device-one-token'),
        tokenFingerprint('device-two-token'),
      ]),
    );
  });

  it('returns Nearby products nearest-first and excludes outside max distance', async () => {
    await createProduct({ title: 'Near phone', location: near });
    await createProduct({
      title: 'Farther phone',
      location: { type: 'Point', coordinates: [95.0717, 22.193] },
    });
    await createProduct({
      title: 'Outside phone',
      location: { type: 'Point', coordinates: [95.1617, 22.193] },
    });

    const results = await new ProductRepository().findNearby(
      near.coordinates[0],
      near.coordinates[1],
      5000,
      20,
    );
    expect(results.map((item) => item.title)).toEqual(['Near phone', 'Farther phone']);
    expect(results[0].distanceMeters).toBeLessThan(results[1].distanceMeters);
  });
});
