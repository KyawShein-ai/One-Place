import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { BuyerAlertModel } from '../src/modules/alerts/alert.model';
import { CategoryModel } from '../src/modules/categories/category.model';
import { FlashDropModel } from '../src/modules/flash-drops/flash-drop.model';
import { FlashDropService } from '../src/modules/flash-drops/flash-drop.service';
import { AlertReplayService } from '../src/modules/matching/alert-replay.service';
import { MatchingEngine } from '../src/modules/matching/matching.engine';
import { DeviceTokenModel } from '../src/modules/notifications/device-token.model';
import { DeviceTokenRepository } from '../src/modules/notifications/device-token.repository';
import { FcmService, type PushSendResult } from '../src/modules/notifications/fcm.service';
import { NotificationReceiptModel } from '../src/modules/notifications/notification-receipt.model';
import { NotificationService } from '../src/modules/notifications/notification.service';
import { restoreProductInventory } from '../src/modules/products/product-inventory';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import { ProductService } from '../src/modules/products/product.service';
import { QueueJobModel } from '../src/modules/queue/job.model';
import { QueueRepository } from '../src/modules/queue/queue.repository';
import { QueueWorker } from '../src/modules/queue/queue.worker';
import { ListingWatchModel } from '../src/modules/watches/listing-watch.model';
import { ListingWatchRepository } from '../src/modules/watches/listing-watch.repository';
import { WatchEvaluationService } from '../src/modules/watches/watch-evaluation.service';
import { WatchService } from '../src/modules/watches/watch.service';
import { queueService } from '../src/modules/queue/queue.service';
import { UserModel } from '../src/modules/users/user.model';

const { authState } = vi.hoisted(() => ({
  authState: { userId: '' },
}));

const sellerId = new Types.ObjectId();
const buyerId = new Types.ObjectId();
const otherBuyerId = new Types.ObjectId();

vi.mock('../src/common/middlewares/auth', async () => {
  const actual = await vi.importActual<typeof import('../src/common/middlewares/auth')>(
    '../src/common/middlewares/auth',
  );

  type Middleware = (
    req: { user?: Record<string, string> },
    _res: unknown,
    next: (error?: unknown) => void,
  ) => void;

  const authenticate: Middleware = (req, _res, next) => {
    req.user = {
      sub: authState.userId,
      email: 'buyer@example.com',
      role: 'buyer',
      sid: '64a0000000000000000000aa',
    };
    next();
  };

  const passThrough: Middleware = (_req, _res, next) => next();

  return {
    ...actual,
    authenticate,
    requireActiveAccount: passThrough,
    requireVerifiedEmail: passThrough,
  };
});

const aiMatch = vi.fn();
vi.mock('../src/modules/ai/ai-matching.service', () => ({
  AiMatchingService: class {
    match = (...args: unknown[]) => aiMatch(...args);
  },
}));

let mongo: MongoMemoryServer;
let watchService: WatchService;
let evaluation: WatchEvaluationService;
let productService: ProductService;

async function createProduct(overrides: Record<string, unknown> = {}) {
  return ProductModel.create({
    title: 'Watched Phone',
    description: 'A genuine phone listing for watch tests',
    price: 100_000,
    category: 'electronics',
    condition: 'used',
    images: [],
    sellerId,
    tags: [],
    quantity: 2,
    soldQuantity: 0,
    status: 'active',
    ...overrides,
  });
}

async function flushEnqueue(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

async function createFlash(productId: Types.ObjectId, flashPrice: number, extra: Record<string, unknown> = {}) {
  const now = new Date();
  return FlashDropModel.create({
    sellerId,
    productId,
    packageId: new Types.ObjectId(),
    packageCode: 'test',
    packageName: 'Test pack',
    durationHours: 24,
    amount: 1000,
    currency: 'MMK',
    originalPrice: 100_000,
    discountPercent: 20,
    discountAmount: 20_000,
    flashPrice,
    status: 'active',
    startsAt: new Date(now.getTime() - 60_000),
    endsAt: new Date(now.getTime() + 60 * 60_000),
    promotionPriority: 1,
    notificationPriority: 1,
    ...extra,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await CategoryModel.create({
    name: 'Electronics',
    slug: 'electronics',
    isActive: true,
    sortOrder: 0,
  });
  await UserModel.create([
    {
      _id: sellerId,
      fullName: 'Watch Seller',
      email: 'seller-watch@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      verifiedEmail: true,
    },
    {
      _id: buyerId,
      fullName: 'Watch Buyer',
      email: 'buyer-watch@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
    {
      _id: otherBuyerId,
      fullName: 'Other Watch Buyer',
      email: 'other-watch@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
  ]);
  watchService = new WatchService(new ListingWatchRepository(), new ProductRepository());
  evaluation = new WatchEvaluationService();
  productService = new ProductService(new ProductRepository());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  authState.userId = String(buyerId);
  aiMatch.mockReset();
  aiMatch.mockResolvedValue({ matched: false, score: 0, reason: 'unused', cached: false });
  await Promise.all([
    ProductModel.deleteMany({}),
    ListingWatchModel.deleteMany({}),
    NotificationReceiptModel.deleteMany({}),
    QueueJobModel.deleteMany({}),
    FlashDropModel.deleteMany({}),
    DeviceTokenModel.deleteMany({}),
    BuyerAlertModel.deleteMany({}),
  ]);
});

describe('Listing Watch API', () => {
  it('POST watch succeeds and snapshots current effective price', async () => {
    const product = await createProduct({ price: 100_000 });
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/watches/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ userId: String(otherBuyerId), price: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(String(product._id));
    expect(res.body.data.isWatched).toBe(true);
    const watch = await ListingWatchModel.findOne({ userId: buyerId, productId: product._id }).lean();
    expect(watch?.lastEffectivePrice).toBe(100_000);
    expect(watch?.lastPurchasable).toBe(true);
    expect(await NotificationReceiptModel.countDocuments({})).toBe(0);
  });

  it('duplicate POST is idempotent and does not fail the cap', async () => {
    const product = await createProduct();
    const app = createApp();
    const first = await request(app)
      .post(`/api/v1/watches/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token');
    const second = await request(app)
      .post(`/api/v1/watches/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token');
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await ListingWatchModel.countDocuments({ userId: buyerId })).toBe(1);
  });

  it('seller cannot watch own listing', async () => {
    const product = await createProduct();
    authState.userId = String(sellerId);
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/watches/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('WATCH_OWN_LISTING');
    expect(await ListingWatchModel.countDocuments({})).toBe(0);
  });

  it('GET is owner-scoped and never exposes another user watches', async () => {
    const mine = await createProduct({ title: 'My watched phone listing' });
    const theirs = await createProduct({ title: 'Their watched phone listing' });
    await ListingWatchModel.create({
      userId: buyerId,
      productId: mine._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await ListingWatchModel.create({
      userId: otherBuyerId,
      productId: theirs._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    const app = createApp();
    const res = await request(app)
      .get('/api/v1/watches')
      .set('Authorization', 'Bearer test-token');
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((item: { id: string }) => item.id);
    expect(ids).toEqual([String(mine._id)]);
  });

  it('hides deleted products from GET /watches', async () => {
    const product = await createProduct();
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    product.status = 'deleted';
    await product.save();
    const app = createApp();
    const res = await request(app)
      .get('/api/v1/watches')
      .set('Authorization', 'Bearer test-token');
    expect(res.body.data.items).toEqual([]);
  });

  it('DELETE is owner-scoped and idempotent', async () => {
    const product = await createProduct();
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await ListingWatchModel.create({
      userId: otherBuyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    const app = createApp();
    const first = await request(app)
      .delete(`/api/v1/watches/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token');
    const second = await request(app)
      .delete(`/api/v1/watches/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token');
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await ListingWatchModel.exists({ userId: buyerId, productId: product._id })).toBeNull();
    expect(await ListingWatchModel.exists({ userId: otherBuyerId, productId: product._id })).not.toBeNull();
  });

  it('enforces the per-user watch cap', async () => {
    const products = [];
    for (let i = 0; i < env.WATCH_MAX_PER_USER; i += 1) {
      products.push(await createProduct({ title: `Watched listing number ${i} xx` }));
    }
    for (const product of products) {
      await watchService.addWatch(String(buyerId), String(product._id));
    }
    const extra = await createProduct({ title: 'One more watched listing xx' });
    await expect(watchService.addWatch(String(buyerId), String(extra._id))).rejects.toMatchObject({
      code: 'WATCH_LIMIT_REACHED',
      statusCode: 400,
    });
    await expect(watchService.addWatch(String(buyerId), String(products[0]._id))).resolves.toMatchObject({
      id: String(products[0]._id),
      isWatched: true,
    });
  });

  it('snapshots flash effective price on create', async () => {
    const product = await createProduct({ price: 100_000 });
    await createFlash(product._id as Types.ObjectId, 80_000);
    await watchService.addWatch(String(buyerId), String(product._id));
    const watch = await ListingWatchModel.findOne({ userId: buyerId, productId: product._id }).lean();
    expect(watch?.lastEffectivePrice).toBe(80_000);
  });

  it('adds isWatched on authenticated product detail only', async () => {
    const product = await createProduct();
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    const authed = await productService.getProductDetail(String(product._id), String(buyerId));
    const anon = await productService.getProductDetail(String(product._id));
    expect(authed.isWatched).toBe(true);
    expect(anon.isWatched).toBeUndefined();
  });
});

describe('Listing Watch evaluation', () => {
  it('price decrease creates a notification', async () => {
    const product = await createProduct({ price: 90_000 });
    const watch = await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
      restockGeneration: 0,
    });
    const result = await evaluation.evaluateProduct(String(product._id));
    expect(result.notified).toBe(1);
    const receipt = await NotificationReceiptModel.findOne({ userId: buyerId }).lean();
    expect(receipt?.source).toBe('watch');
    expect(receipt?.alertId).toBeFalsy();
    expect(receipt?.dedupeKey).toBe(`push:watch:${String(watch._id)}:price:90000`);
    expect(await QueueJobModel.countDocuments({ type: 'SEND_PUSH' })).toBe(1);
    expect(await QueueJobModel.countDocuments({ type: 'MATCH_PRODUCT' })).toBe(0);
    expect(aiMatch).not.toHaveBeenCalled();
  });

  it('a later genuine price drop can notify again', async () => {
    const product = await createProduct({ price: 90_000 });
    const watch = await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await evaluation.evaluateProduct(String(product._id));
    product.price = 95_000;
    await product.save();
    await evaluation.evaluateProduct(String(product._id));
    product.price = 80_000;
    await product.save();
    await evaluation.evaluateProduct(String(product._id));
    const keys = (await NotificationReceiptModel.find({}).lean()).map((row) => row.dedupeKey).sort();
    expect(keys).toEqual([
      `push:watch:${String(watch._id)}:price:80000`,
      `push:watch:${String(watch._id)}:price:90000`,
    ]);
  });

  it('price increase creates no notification', async () => {
    const product = await createProduct({ price: 110_000 });
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    const result = await evaluation.evaluateProduct(String(product._id));
    expect(result.notified).toBe(0);
    expect(await NotificationReceiptModel.countDocuments({})).toBe(0);
    const watch = await ListingWatchModel.findOne({ userId: buyerId }).lean();
    expect(watch?.lastEffectivePrice).toBe(110_000);
  });

  it('Flash effective price decrease creates a notification', async () => {
    const product = await createProduct({ price: 100_000 });
    await createFlash(product._id as Types.ObjectId, 80_000);
    const watch = await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await evaluation.evaluateProduct(String(product._id));
    const receipt = await NotificationReceiptModel.findOne({}).lean();
    expect(receipt?.dedupeKey).toBe(`push:watch:${String(watch._id)}:price:80000`);
  });

  it('Flash expiration does not create a price-drop notification', async () => {
    const product = await createProduct({ price: 100_000 });
    const flash = await createFlash(product._id as Types.ObjectId, 80_000, {
      endsAt: new Date(Date.now() - 1000),
    });
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 80_000,
      lastPurchasable: true,
    });
    await new FlashDropService().expireDue();
    await flushEnqueue();
    await evaluation.evaluateProduct(String(product._id));
    expect(await NotificationReceiptModel.countDocuments({})).toBe(0);
    const watch = await ListingWatchModel.findOne({}).lean();
    expect(watch?.lastEffectivePrice).toBe(100_000);
    expect(String((await FlashDropModel.findById(flash._id).lean())?.status)).toBe('expired');
  });

  it('restock creates a notification', async () => {
    const product = await createProduct({ quantity: 2, status: 'active' });
    const watch = await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: false,
      restockGeneration: 0,
    });
    await evaluation.evaluateProduct(String(product._id));
    const receipt = await NotificationReceiptModel.findOne({}).lean();
    expect(receipt?.dedupeKey).toBe(`push:watch:${String(watch._id)}:restock:0`);
    const updated = await ListingWatchModel.findById(watch._id).lean();
    expect(updated?.lastPurchasable).toBe(true);
    expect(updated?.restockGeneration).toBe(1);
  });

  it('already-purchasable product does not create a restock notification', async () => {
    const product = await createProduct({ quantity: 2, status: 'active' });
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await evaluation.evaluateProduct(String(product._id));
    expect(await NotificationReceiptModel.countDocuments({})).toBe(0);
  });

  it('excludes the listing seller from fan-out', async () => {
    const product = await createProduct({ price: 50_000 });
    await ListingWatchModel.create({
      userId: sellerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: false,
    });
    await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await evaluation.evaluateProduct(String(product._id));
    expect(await NotificationReceiptModel.countDocuments({ userId: sellerId })).toBe(0);
    expect(await NotificationReceiptModel.countDocuments({ userId: buyerId })).toBe(1);
  });

  it('duplicate evaluation and queue retry do not duplicate receipts', async () => {
    const product = await createProduct({ price: 80_000 });
    const watch = await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    await evaluation.evaluateProduct(String(product._id));
    await evaluation.evaluateProduct(String(product._id));
    expect(await NotificationReceiptModel.countDocuments({})).toBe(1);

    const matching = { matchProduct: vi.fn() };
    const worker = new QueueWorker(
      new QueueRepository(),
      matching as unknown as MatchingEngine,
      { matchExistingProducts: vi.fn() } as unknown as AlertReplayService,
      { sendAlertPush: vi.fn() } as unknown as NotificationService,
      evaluation,
    );
    await new QueueRepository().enqueueOrRequeue({
      type: 'WATCH_PRODUCT',
      dedupeKey: `watch:product:${String(product._id)}`,
      payload: { productId: String(product._id) },
    });
    const tick = () =>
      (worker as unknown as { tick(): Promise<void> }).tick();
    await tick();
    expect(matching.matchProduct).not.toHaveBeenCalled();
    expect(aiMatch).not.toHaveBeenCalled();
    expect(await NotificationReceiptModel.countDocuments({})).toBe(1);
    expect(watch._id).toBeTruthy();
  });

  it('enqueues WATCH_PRODUCT after product update and inventory restore', async () => {
    const product = await createProduct({ price: 100_000, quantity: 0, status: 'sold' });
    await ProductModel.updateOne(
      { _id: product._id },
      { $set: { price: 90_000, quantity: 2, status: 'active' } },
    );
    await queueService.enqueueWatchProduct(String(product._id));
    expect(
      await QueueJobModel.exists({ type: 'WATCH_PRODUCT', 'payload.productId': String(product._id) }),
    ).not.toBeNull();
    expect(await QueueJobModel.exists({ type: 'MATCH_PRODUCT', 'payload.productId': String(product._id) })).toBeNull();

    await QueueJobModel.deleteMany({});
    await restoreProductInventory(product._id as Types.ObjectId, 1, '');
    await queueService.enqueueWatchProduct(String(product._id));
    expect(
      await QueueJobModel.exists({ type: 'WATCH_PRODUCT', 'payload.productId': String(product._id) }),
    ).not.toBeNull();
  });
});

describe('Listing Watch notifications compatibility', () => {
  it('keeps existing alert receipts and mark-read ownership', async () => {
    const alertId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const mine = await NotificationReceiptModel.create({
      userId: buyerId,
      alertId,
      productId,
      dedupeKey: `push:alert:${alertId}:product:${productId}`,
      title: 'Match found',
      body: 'A listing matches your alert',
      status: 'sent',
    });
    await NotificationReceiptModel.create({
      userId: otherBuyerId,
      alertId,
      productId,
      dedupeKey: `push:alert:${alertId}:product:${new Types.ObjectId()}`,
      title: 'Other',
      body: 'Other body',
      status: 'sent',
    });
    const service = new NotificationService();
    const page = await service.listInbox(String(buyerId));
    expect(page.items).toHaveLength(1);
    expect(page.items[0].alertId).toBe(String(alertId));
    await expect(service.markRead(String(otherBuyerId), String(mine._id))).rejects.toMatchObject({
      code: 'NOTIFICATION_NOT_FOUND',
    });
    const marked = await service.markRead(String(buyerId), String(mine._id));
    expect(marked.read).toBe(true);
  });

  it('lists watch receipts with empty alertId and stale FCM uses existing failure behavior', async () => {
    const product = await createProduct();
    const watch = await ListingWatchModel.create({
      userId: buyerId,
      productId: product._id,
      lastEffectivePrice: 100_000,
      lastPurchasable: true,
    });
    const dedupeKey = `push:watch:${String(watch._id)}:price:90000`;
    await NotificationReceiptModel.create({
      userId: buyerId,
      watchId: watch._id,
      productId: product._id,
      source: 'watch',
      dedupeKey,
      title: 'Price dropped',
      body: 'Now cheaper',
      status: 'queued',
    });
    const inbox = await new NotificationService().listInbox(String(buyerId));
    expect(inbox.items[0].alertId).toBe('');
    expect(inbox.items[0].productId).toBe(String(product._id));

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
      watchId: String(watch._id),
      productId: String(product._id),
      title: 'Price dropped',
      body: 'Now cheaper',
      dedupeKey,
      source: 'watch',
      eventType: 'PRICE_DROP',
    });
    expect((await DeviceTokenModel.findOne({ token: 'invalid-token-value' }).lean())?.isActive).toBe(false);
    expect((await NotificationReceiptModel.findOne({ dedupeKey }).lean())?.status).toBe('sent');
  });
});
