import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { AppError } from '../src/common/errors/app-error';
import { CategoryModel } from '../src/modules/categories/category.model';
import { NotificationReceiptModel } from '../src/modules/notifications/notification-receipt.model';
import { ProductModel } from '../src/modules/products/product.model';
import { QueueJobModel } from '../src/modules/queue/job.model';
import { ReportModel } from '../src/modules/reports/report.model';
import { UserModel } from '../src/modules/users/user.model';

const { authState } = vi.hoisted(() => ({
  authState: { userId: '', role: 'buyer' },
}));

const sellerId = new Types.ObjectId();
const buyerId = new Types.ObjectId();
const otherBuyerId = new Types.ObjectId();
const adminId = new Types.ObjectId();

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
    if (!authState.userId) {
      next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
      return;
    }
    req.user = {
      sub: authState.userId,
      email: 'buyer@example.com',
      role: authState.role,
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

let mongo: MongoMemoryServer;

async function createProduct(overrides: Record<string, unknown> = {}) {
  return ProductModel.create({
    title: 'Reported Phone',
    description: 'A genuine phone listing for report tests',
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

function asBuyer() {
  authState.userId = String(buyerId);
  authState.role = 'buyer';
}

function asAdmin() {
  authState.userId = String(adminId);
  authState.role = 'admin';
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await ReportModel.syncIndexes();
  await CategoryModel.create({
    name: 'Electronics',
    slug: 'electronics',
    isActive: true,
    sortOrder: 0,
  });
  await UserModel.create([
    {
      _id: sellerId,
      fullName: 'Report Seller',
      email: 'seller-report@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      verifiedEmail: true,
    },
    {
      _id: buyerId,
      fullName: 'Report Buyer',
      email: 'buyer-report@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
    {
      _id: otherBuyerId,
      fullName: 'Other Report Buyer',
      email: 'other-report@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
    {
      _id: adminId,
      fullName: 'Report Admin',
      email: 'admin-report@oneplace.test',
      passwordHash: 'hash',
      role: 'admin',
      verifiedEmail: true,
    },
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  asBuyer();
  await Promise.all([
    ProductModel.deleteMany({}),
    ReportModel.deleteMany({}),
    QueueJobModel.deleteMany({}),
    NotificationReceiptModel.deleteMany({}),
  ]);
});

describe('Buyer product reports', () => {
  it('authenticated non-owner can report a listing', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.productId).toBe(String(product._id));
    expect(res.body.data.reason).toBe('scam_or_fraud');
    expect(res.body.data.status).toBe('open');
    expect(res.body.data.id).toBeTruthy();
    expect(res.body.data.createdAt).toBeTruthy();
  });

  it('stores reporterId from the authenticated session', async () => {
    const product = await createProduct();
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'counterfeit' });

    const stored = await ReportModel.findOne({ targetId: product._id }).lean();
    expect(String(stored?.reporterId)).toBe(String(buyerId));
  });

  it('stores targetType as product', async () => {
    const product = await createProduct();
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'prohibited_item' });

    const stored = await ReportModel.findOne({ targetId: product._id }).lean();
    expect(stored?.targetType).toBe('product');
  });

  it('stores status as open', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'misleading_listing' });

    expect(res.body.data.status).toBe('open');
    const stored = await ReportModel.findOne({ targetId: product._id }).lean();
    expect(stored?.status).toBe('open');
  });

  it('guest cannot report', async () => {
    const product = await createProduct();
    authState.userId = '';
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .send({ reason: 'scam_or_fraud' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('owner cannot report own listing', async () => {
    const product = await createProduct();
    authState.userId = String(sellerId);
    authState.role = 'seller';
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REPORT_OWN_LISTING');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('unknown product returns PRODUCT_NOT_FOUND', async () => {
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${new Types.ObjectId().toString()}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('deleted product returns PRODUCT_NOT_FOUND', async () => {
    const product = await createProduct({ status: 'deleted' });
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('paused product can be reported', async () => {
    const product = await createProduct({ status: 'paused' });
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'inappropriate_content' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('open');
    expect(await ProductModel.findById(product._id).then((doc) => doc?.status)).toBe('paused');
  });

  it('sold product can be reported', async () => {
    const product = await createProduct({ status: 'sold' });
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'wrong_product' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('open');
    expect(await ProductModel.findById(product._id).then((doc) => doc?.status)).toBe('sold');
  });

  it('invalid reason is rejected', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'not_a_real_reason' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('other without details returns REPORT_DETAILS_REQUIRED', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'other' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('REPORT_DETAILS_REQUIRED');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('details longer than 1000 characters are rejected', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud', details: 'x'.repeat(1001) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('duplicate report returns REPORT_ALREADY_EXISTS', async () => {
    const product = await createProduct();
    const app = createApp();
    const first = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });
    const second = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'counterfeit' });

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('REPORT_ALREADY_EXISTS');
    expect(second.body.error.message).toBe('You already reported this listing.');
  });

  it('duplicate attempt leaves only one document', async () => {
    const product = await createProduct();
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'counterfeit' });

    expect(await ReportModel.countDocuments({ reporterId: buyerId, targetId: product._id })).toBe(1);
  });

  it('client cannot spoof reporterId', async () => {
    const product = await createProduct();
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({
        reason: 'scam_or_fraud',
        reporterId: String(otherBuyerId),
        userId: String(otherBuyerId),
      });

    const stored = await ReportModel.findOne({ targetId: product._id }).lean();
    expect(String(stored?.reporterId)).toBe(String(buyerId));
    expect(String(stored?.reporterId)).not.toBe(String(otherBuyerId));
  });

  it('client cannot spoof sellerId', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({
        reason: 'scam_or_fraud',
        sellerId: String(buyerId),
      });

    expect(res.status).toBe(200);
    const stored = await ReportModel.findOne({ targetId: product._id }).lean();
    expect(stored).toBeTruthy();
    expect((stored as { sellerId?: unknown } | null)?.sellerId).toBeUndefined();
  });

  it('client cannot spoof status', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({
        reason: 'scam_or_fraud',
        status: 'resolved',
        targetType: 'user',
        targetId: String(otherBuyerId),
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('open');
    const stored = await ReportModel.findOne({ targetId: product._id }).lean();
    expect(stored?.status).toBe('open');
    expect(stored?.targetType).toBe('product');
    expect(String(stored?.targetId)).toBe(String(product._id));
  });

  it('purchase is not required to report', async () => {
    const product = await createProduct();
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(res.status).toBe(200);
  });

  it('creating a report does not enqueue a QueueJob', async () => {
    const product = await createProduct();
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(await QueueJobModel.countDocuments({})).toBe(0);
  });

  it('creating a report does not create a NotificationReceipt', async () => {
    const product = await createProduct();
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    expect(await NotificationReceiptModel.countDocuments({})).toBe(0);
  });

  it('existing GET /products/:id still works after a report', async () => {
    const product = await createProduct({ title: 'Still visible phone listing' });
    const app = createApp();
    await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    const res = await request(app).get(`/api/v1/products/${String(product._id)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(String(product._id));
    expect(res.body.data.title).toBe('Still visible phone listing');
    expect(res.body.data.status).toBe('active');
  });

  it('existing GET /admin/reports still works', async () => {
    asAdmin();
    const app = createApp();
    const res = await request(app)
      .get('/api/v1/admin/reports')
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });

  it('new buyer report appears in admin report results', async () => {
    const product = await createProduct();
    const app = createApp();
    const created = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud', details: 'Looks like a scam listing.' });

    expect(created.status).toBe(200);
    asAdmin();
    const res = await request(app)
      .get('/api/v1/admin/reports')
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(created.body.data.id);
    const row = res.body.data.items.find((item: { id: string }) => item.id === created.body.data.id);
    expect(row.targetType).toBe('product');
    expect(row.targetId).toBe(String(product._id));
    expect(row.reason).toBe('scam_or_fraud');
    expect(row.status).toBe('open');
    expect(row.reporterId).toBe(String(buyerId));
  });

  it('buyer GET and DELETE report routes do not exist', async () => {
    const product = await createProduct();
    const app = createApp();
    const created = await request(app)
      .post(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token')
      .send({ reason: 'scam_or_fraud' });

    const list = await request(app)
      .get('/api/v1/reports')
      .set('Authorization', 'Bearer test-token');
    const getOne = await request(app)
      .get(`/api/v1/reports/${created.body.data.id}`)
      .set('Authorization', 'Bearer test-token');
    const remove = await request(app)
      .delete(`/api/v1/reports/products/${String(product._id)}`)
      .set('Authorization', 'Bearer test-token');

    expect(list.status).toBe(404);
    expect(getOne.status).toBe(404);
    expect(remove.status).toBe(404);
  });
});
