import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { UserModel } from '../src/modules/users/user.model';
import { ProductModel } from '../src/modules/products/product.model';
import { UserSessionModel } from '../src/modules/auth/session.model';
import { seedWeek5Catalog } from '../src/modules/subscriptions/seed-week5-catalog';
import { SubscriptionService } from '../src/modules/subscriptions/subscription.service';
import { FlashDropService } from '../src/modules/flash-drops/flash-drop.service';
import { BusinessService } from '../src/modules/business/business.service';
import { RevenueService } from '../src/modules/revenue/revenue.service';
import { RevenueTransactionModel } from '../src/modules/revenue/revenue.model';
import { SubscriptionPlanModel } from '../src/modules/subscriptions/subscription-plan.model';
import { FlashDropPackageModel } from '../src/modules/flash-drops/flash-drop-package.model';
import '../src/modules/payments/platform-payment.model';
import '../src/modules/subscriptions/subscription.model';
import '../src/modules/flash-drops/flash-drop.model';
import '../src/modules/business/business-profile.model';

const sellerId = new Types.ObjectId().toString();
const otherSellerId = new Types.ObjectId().toString();
const adminId = new Types.ObjectId().toString();

let mongo: MongoMemoryServer;
let subscriptions: SubscriptionService;
let flashDrops: FlashDropService;
let business: BusinessService;
let revenue: RevenueService;
let productId: string;
let planId: string;
let packageId: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  subscriptions = new SubscriptionService();
  flashDrops = new FlashDropService();
  business = new BusinessService();
  revenue = new RevenueService();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  await seedWeek5Catalog();

  await UserModel.create([
    {
      _id: new Types.ObjectId(sellerId),
      fullName: 'Seller One',
      email: 'seller1@test.com',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: new Types.ObjectId(otherSellerId),
      fullName: 'Seller Two',
      email: 'seller2@test.com',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: new Types.ObjectId(adminId),
      fullName: 'Admin',
      email: 'admin@test.com',
      passwordHash: 'hash',
      role: 'admin',
      status: 'ACTIVE',
      verifiedEmail: true,
    },
  ]);

  const product = await ProductModel.create({
    title: 'Flash Product',
    description: 'Week 5 flash product',
    price: 50_000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/p.jpg'],
    sellerId: new Types.ObjectId(sellerId),
    status: 'active',
    tags: [],
  });
  productId = product._id.toString();

  const plan = await SubscriptionPlanModel.findOne({ code: 'market_monthly' }).exec();
  planId = plan!._id.toString();
  const pkg = await FlashDropPackageModel.findOne({ code: 'flash_6h' }).exec();
  packageId = pkg!._id.toString();
});

describe('Week 5 subscriptions', () => {
  it('lists plans and activates subscription after successful payment with revenue', async () => {
    const plans = await subscriptions.listPlans();
    expect(plans.length).toBeGreaterThanOrEqual(2);

    const checkout = await subscriptions.startCheckout(sellerId, planId);
    expect(checkout.status).toBe('pending');
    expect(checkout.amount).toBe(10_000);

    const init = await subscriptions.initializePayment(
      sellerId,
      checkout.id,
      'card',
      'sub-pay-1',
    );
    expect(init.payment.status).toBe('pending');
    expect(init.payment.amount).toBe(10_000);

    const processed = await subscriptions.processPayment(sellerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Seller One',
    });
    expect(processed.status).toBe('succeeded');

    const active = await subscriptions.getMine(sellerId, checkout.id);
    expect(active.status).toBe('active');
    expect(active.receipt).toBeTruthy();

    const analytics = await revenue.getAnalytics();
    expect(analytics.subscriptionRevenue).toBe(10_000);
    expect(analytics.totalRevenue).toBe(10_000);
    expect(analytics.expiredSubscriptions).toBe(0);
    expect(analytics.activeFlashDrops).toBe(0);

    // Duplicate process is idempotent — no duplicate revenue
    await subscriptions.processPayment(sellerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Seller One',
    });
    expect(await RevenueTransactionModel.countDocuments({}).exec()).toBe(1);
  });

  it('ignores client paymentSuccess flags and keeps failed payments from creating revenue', async () => {
    const checkout = await subscriptions.startCheckout(sellerId, planId);
    const init = await subscriptions.initializePayment(
      sellerId,
      checkout.id,
      'card',
      'sub-force-success-1',
    );
    const forged = {
      method: 'card' as const,
      cardNumber: '4111111111110002',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Seller One',
      paymentSuccess: true,
    };
    const processed = await subscriptions.processPayment(
      sellerId,
      init.payment.id,
      forged,
    );
    expect(processed.status).toBe('failed');
    const sub = await subscriptions.getMine(sellerId, checkout.id);
    expect(sub.status).toBe('pending');
    expect(await RevenueTransactionModel.countDocuments({}).exec()).toBe(0);
  });

  it('does not activate or recognize revenue on failed payment', async () => {
    const checkout = await subscriptions.startCheckout(sellerId, planId);
    const init = await subscriptions.initializePayment(
      sellerId,
      checkout.id,
      'card',
      'sub-fail-1',
    );
    const processed = await subscriptions.processPayment(sellerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111110002',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Seller One',
    });
    expect(processed.status).toBe('failed');
    const sub = await subscriptions.getMine(sellerId, checkout.id);
    expect(sub.status).toBe('pending');
    expect(await RevenueTransactionModel.countDocuments({}).exec()).toBe(0);
  });

  it('blocks buyers who are not verified sellers', async () => {
    const buyerId = new Types.ObjectId().toString();
    await UserModel.create({
      _id: new Types.ObjectId(buyerId),
      fullName: 'Buyer',
      email: 'buyer@test.com',
      passwordHash: 'hash',
      role: 'buyer',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'unverified' },
    });
    await expect(subscriptions.startCheckout(buyerId, planId)).rejects.toMatchObject({
      code: 'SELLER_REQUIRED',
    });
  });
});

describe('Week 5 flash drops', () => {
  it('activates flash drop after payment and records revenue', async () => {
    const created = await flashDrops.create(sellerId, productId, packageId, 20);
    expect(created.status).toBe('pending_payment');

    const init = await flashDrops.initializePayment(
      sellerId,
      created.id,
      'mobile',
      'flash-pay-1',
    );
    const processed = await flashDrops.processPayment(sellerId, init.payment.id, {
      method: 'mobile',
      wallet: 'kbz',
      phone: '0912345678',
      confirmationCode: '123456',
    });
    expect(processed.status).toBe('succeeded');

    const active = await flashDrops.getMine(sellerId, created.id);
    expect(active.status).toBe('active');
    expect(active.endsAt).toBeTruthy();

    const analytics = await revenue.getAnalytics();
    expect(analytics.flashDropRevenue).toBe(3_000);
  });

  it('enforces seller ownership', async () => {
    const created = await flashDrops.create(sellerId, productId, packageId, 20);
    await expect(flashDrops.getMine(otherSellerId, created.id)).rejects.toMatchObject({
      code: 'FLASH_DROP_NOT_FOUND',
    });
  });
});

describe('Week 5 business verification', () => {
  it('supports submit and admin approve without auto-badge until subscription', async () => {
    await business.upsertDraft(sellerId, {
      storeName: 'One Mart',
      storeAddress: '123 Main St',
      city: 'Yangon',
      longitude: 96.1951,
      latitude: 16.8409,
      storePhotoPath: `/uploads/private/${sellerId}/store.jpg`,
      businessLicensePath: `/uploads/private/${sellerId}/license.jpg`,
      nrcImagePath: `/uploads/private/${sellerId}/nrc.jpg`,
    });
    const submitted = await business.submit(sellerId);
    expect(submitted.verificationStatus).toBe('submitted');
    expect(submitted.verifiedBadgeActive).toBe(false);

    const list = await business.listForAdmin('submitted');
    expect(list.items).toHaveLength(1);

    const reviewed = await business.review(adminId, list.items[0].id, 'approved', 'Looks good');
    expect(reviewed.verificationStatus).toBe('approved');
    // Badge still false until active subscription
    expect(reviewed.verifiedBadgeActive).toBe(false);

    const checkout = await subscriptions.startCheckout(sellerId, planId);
    const init = await subscriptions.initializePayment(
      sellerId,
      checkout.id,
      'card',
      'badge-pay-1',
    );
    await subscriptions.processPayment(sellerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Seller One',
    });
    await subscriptions.refreshBadge(sellerId);
    const profile = await business.getMine(sellerId);
    expect(profile?.verifiedBadgeActive).toBe(true);
  });

  it('rejects submit without NRC, license, store photo, and GPS', async () => {
    await business.upsertDraft(sellerId, {
      storeName: 'Incomplete Mart',
      storeAddress: '123 Main St',
    });
    await expect(business.submit(sellerId)).rejects.toMatchObject({
      code: 'DOCUMENTS_REQUIRED',
    });
  });
});

describe('Week 5 subscription cancel and ownership', () => {
  it('cancels active subscription and blocks cross-user access', async () => {
    const checkout = await subscriptions.startCheckout(sellerId, planId);
    const init = await subscriptions.initializePayment(
      sellerId,
      checkout.id,
      'card',
      'sub-cancel-1',
    );
    await subscriptions.processPayment(sellerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Seller One',
    });
    const cancelled = await subscriptions.cancel(sellerId, checkout.id);
    expect(cancelled.status).toBe('cancelled');
    await expect(subscriptions.getMine(otherSellerId, checkout.id)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_NOT_FOUND',
    });
  });
});

describe('Week 5 admin API authorization', () => {
  async function issueToken(userId: string, email: string, role: 'admin' | 'seller') {
    const session = await UserSessionModel.create({
      userId: new Types.ObjectId(userId),
      deviceId: `device-${userId}`,
      deviceName: 'Vitest',
      platform: 'web',
      ipAddress: '127.0.0.1',
      refreshTokenHash: `hash-${userId}-${Date.now()}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastActiveAt: new Date(),
    });
    return jwt.sign(
      { sub: userId, email, role, sid: session._id.toString() },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
  }

  it('allows admin revenue and blocks seller', async () => {
    const app = createApp();
    const adminToken = await issueToken(adminId, 'admin@test.com', 'admin');
    const sellerToken = await issueToken(sellerId, 'seller1@test.com', 'seller');

    const ok = await request(app)
      .get('/api/v1/admin/revenue')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);

    const forbidden = await request(app)
      .get('/api/v1/admin/revenue')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(forbidden.status).toBe(403);
  });

  it('blocks seller IDOR on admin user detail and strips NRC raw text', async () => {
    const app = createApp();
    const adminToken = await issueToken(adminId, 'admin@test.com', 'admin');
    const sellerToken = await issueToken(sellerId, 'seller1@test.com', 'seller');

    const forbidden = await request(app)
      .get(`/api/v1/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(forbidden.status).toBe(403);

    const ok = await request(app)
      .get(`/api/v1/admin/users/${sellerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.nrcVerification).toBeUndefined();
    expect(ok.body.data.passwordHash).toBeUndefined();
    expect(ok.body.data).not.toHaveProperty('nrcNumber');
    expect(ok.body.data).not.toHaveProperty('rawText');
  });
});
