import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { AppError } from '../src/common/errors/app-error';
import { OrderModel } from '../src/modules/orders/order.model';
import { ProductModel } from '../src/modules/products/product.model';
import { UserModel } from '../src/modules/users/user.model';
import { addCalendarDays, startOfYangonDay, yangonYmd } from '../src/modules/profits/profit.range';

const { authState } = vi.hoisted(() => ({
  authState: { userId: '' },
}));

const sellerAId = new Types.ObjectId();
const sellerBId = new Types.ObjectId();
const businessSellerId = new Types.ObjectId();
const buyerId = new Types.ObjectId();
const inactiveSellerId = new Types.ObjectId();
const unverifiedSellerId = new Types.ObjectId();
const productAId = new Types.ObjectId();
const productBId = new Types.ObjectId();
const buyerCustomerId = new Types.ObjectId();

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
      email: 'seller-a@oneplace.test',
      role: 'seller',
      sid: '64a0000000000000000000aa',
    };
    next();
  };

  return {
    ...actual,
    authenticate,
  };
});

let mongo: MongoMemoryServer;
const app = createApp();

const delivery = {
  fullName: 'Buyer Customer',
  phone: '0911111111',
  address: '123 Test Street',
  city: 'Yangon',
  township: 'Bahan',
};

function asUser(id: Types.ObjectId | string) {
  authState.userId = String(id);
}

function asUnauthenticated() {
  authState.userId = '';
}

function summary(query: Record<string, string> = { range: 'allTime' }) {
  return request(app).get('/api/v1/seller/profits/summary').query(query);
}

async function seedUsers() {
  await UserModel.create([
    {
      _id: sellerAId,
      fullName: 'Seller A',
      email: 'seller-a@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: sellerBId,
      fullName: 'Seller B',
      email: 'seller-b@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: businessSellerId,
      fullName: 'Business Seller',
      email: 'business-seller@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'business',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: buyerId,
      fullName: 'Buyer User',
      email: 'buyer-profit@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      status: 'ACTIVE',
      verifiedEmail: true,
    },
    {
      _id: inactiveSellerId,
      fullName: 'Inactive Seller',
      email: 'inactive-seller-profit@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'INACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: unverifiedSellerId,
      fullName: 'Unverified Seller',
      email: 'unverified-seller-profit@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      sellerType: 'personal',
      status: 'ACTIVE',
      verifiedEmail: false,
      sellerVerification: { status: 'verified' },
    },
  ]);
}

async function seedProducts() {
  await ProductModel.create([
    {
      _id: productAId,
      title: 'Live Price Phone',
      description: 'Current listing price must not rewrite historical sales',
      price: 999_999,
      category: 'electronics',
      condition: 'used',
      images: [],
      sellerId: sellerAId,
      tags: [],
      quantity: 10,
      soldQuantity: 99,
      status: 'active',
    },
    {
      _id: productBId,
      title: 'Accessory',
      description: 'Second listing for product breakdown',
      price: 5_000,
      category: 'electronics',
      condition: 'new',
      images: [],
      sellerId: sellerAId,
      tags: [],
      quantity: 10,
      soldQuantity: 3,
      status: 'active',
    },
  ]);
}

let orderSeq = 0;

async function createOrder(input: {
  sellerId: Types.ObjectId;
  status: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  paymentStatus: 'pending' | 'processing' | 'succeeded' | 'failed' | 'cancelled' | 'expired';
  total: number;
  items: Array<{
    productId: Types.ObjectId;
    title: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  createdAt?: Date;
}) {
  orderSeq += 1;
  const created = await OrderModel.create({
    orderNumber: `OP-PROFIT-${orderSeq}-${Date.now()}`,
    buyerId: buyerCustomerId,
    sellerId: input.sellerId,
    items: input.items.map((item) => ({
      productId: item.productId,
      sellerId: input.sellerId,
      title: item.title,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
    delivery,
    subtotal: input.total,
    total: input.total,
    currency: 'MMK',
    paymentMethod: 'card',
    paymentStatus: input.paymentStatus,
    paymentId: new Types.ObjectId(),
    transactionId: `txn-profit-${orderSeq}-${new Types.ObjectId().toString()}`,
    checkoutSessionId: new Types.ObjectId(),
    status: input.status,
    statusHistory: [],
  });
  if (input.createdAt) {
    await OrderModel.collection.updateOne(
      { _id: created._id },
      { $set: { createdAt: input.createdAt, updatedAt: input.createdAt } },
    );
    const refreshed = await OrderModel.findById(created._id).lean().exec();
    if (!refreshed) return created;
    return refreshed as typeof created;
  }
  return created;
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await UserModel.syncIndexes();
  await ProductModel.syncIndexes();
  await OrderModel.syncIndexes();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  asUser(sellerAId);
  orderSeq = 0;
  await Promise.all([UserModel.deleteMany({}), ProductModel.deleteMany({}), OrderModel.deleteMany({})]);
  await seedUsers();
  await seedProducts();
});

describe('GET /api/v1/seller/profits/summary', () => {
  it('allows a personal seller to read their own sales summary', async () => {
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 10_000,
      items: [
        {
          productId: productAId,
          title: 'Snapshotted Phone',
          unitPrice: 10_000,
          quantity: 1,
          lineTotal: 10_000,
        },
      ],
    });

    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.totalSales).toBe(10_000);
    expect(res.body.data.orderCount).toBe(1);
    expect(res.body.data.currency).toBe('MMK');
    expect(res.body.data.timezone).toBe('Asia/Yangon');
    expect(res.body.data).not.toHaveProperty('sellerId');
  });

  it('allows a business seller to use the same Profit API', async () => {
    asUser(businessSellerId);
    await createOrder({
      sellerId: businessSellerId,
      status: 'delivered',
      paymentStatus: 'succeeded',
      total: 8_000,
      items: [
        {
          productId: productAId,
          title: 'Business sale',
          unitPrice: 8_000,
          quantity: 1,
          lineTotal: 8_000,
        },
      ],
    });

    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.body.data.totalSales).toBe(8_000);
  });

  it('returns 403 for a buyer', async () => {
    asUser(buyerId);
    const res = await summary();
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 401 when unauthenticated', async () => {
    asUnauthenticated();
    const res = await summary();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 for an inactive seller', async () => {
    asUser(inactiveSellerId);
    const res = await summary();
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_UNAVAILABLE');
  });

  it('returns 403 for an unverified email', async () => {
    asUser(unverifiedSellerId);
    const res = await summary();
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('does not trust a client-provided sellerId query', async () => {
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 10_000,
      items: [
        {
          productId: productAId,
          title: 'A',
          unitPrice: 10_000,
          quantity: 1,
          lineTotal: 10_000,
        },
      ],
    });
    await createOrder({
      sellerId: sellerBId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 777_777,
      items: [
        {
          productId: productAId,
          title: 'B',
          unitPrice: 777_777,
          quantity: 1,
          lineTotal: 777_777,
        },
      ],
    });

    const rejected = await summary({ range: 'allTime', sellerId: String(sellerBId) });
    expect(rejected.status).toBe(400);

    const own = await summary({ range: 'allTime' });
    expect(own.status).toBe(200);
    expect(own.body.data.totalSales).toBe(10_000);
    expect(own.body.data.totalSales).not.toBe(777_777);
  });

  it('scopes data to req.user.sub so seller A cannot see seller B', async () => {
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 12_000,
      items: [
        {
          productId: productAId,
          title: 'A',
          unitPrice: 12_000,
          quantity: 1,
          lineTotal: 12_000,
        },
      ],
    });
    await createOrder({
      sellerId: sellerBId,
      status: 'delivered',
      paymentStatus: 'succeeded',
      total: 90_000,
      items: [
        {
          productId: productAId,
          title: 'B',
          unitPrice: 90_000,
          quantity: 1,
          lineTotal: 90_000,
        },
      ],
    });

    asUser(sellerAId);
    const a = await summary();
    expect(a.body.data.totalSales).toBe(12_000);

    asUser(sellerBId);
    const b = await summary();
    expect(b.body.data.totalSales).toBe(90_000);
  });

  it('counts confirmed, processing, shipped, and delivered paid orders and excludes cancelled and unpaid', async () => {
    const specs = [
      { status: 'confirmed' as const, total: 10_000, qty: 1 },
      { status: 'processing' as const, total: 20_000, qty: 2 },
      { status: 'shipped' as const, total: 30_000, qty: 1 },
      { status: 'delivered' as const, total: 40_000, qty: 1 },
    ];
    for (const spec of specs) {
      await createOrder({
        sellerId: sellerAId,
        status: spec.status,
        paymentStatus: 'succeeded',
        total: spec.total,
        items: [
          {
            productId: productAId,
            title: 'Snapshotted Phone',
            unitPrice: spec.total / spec.qty,
            quantity: spec.qty,
            lineTotal: spec.total,
          },
        ],
      });
    }

    await createOrder({
      sellerId: sellerAId,
      status: 'cancelled',
      paymentStatus: 'succeeded',
      total: 50_000,
      items: [
        {
          productId: productAId,
          title: 'Cancelled Phone',
          unitPrice: 50_000,
          quantity: 1,
          lineTotal: 50_000,
        },
      ],
    });
    await createOrder({
      sellerId: sellerAId,
      status: 'pending',
      paymentStatus: 'succeeded',
      total: 999,
      items: [
        {
          productId: productAId,
          title: 'Pending',
          unitPrice: 999,
          quantity: 1,
          lineTotal: 999,
        },
      ],
    });
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'failed',
      total: 888,
      items: [
        {
          productId: productAId,
          title: 'Failed pay',
          unitPrice: 888,
          quantity: 1,
          lineTotal: 888,
        },
      ],
    });

    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.body.data.totalSales).toBe(100_000);
    expect(res.body.data.orderCount).toBe(4);
    expect(res.body.data.unitsSold).toBe(5);
    expect(res.body.data.averageOrderValue).toBe(25_000);
    expect(res.body.data.cancelledOrderCount).toBe(1);
    expect(res.body.data.cancelledAmount).toBe(50_000);
    const dailyTotal = (res.body.data.dailySales as Array<{ sales: number }>).reduce(
      (sum, row) => sum + row.sales,
      0,
    );
    expect(dailyTotal).toBe(100_000);
  });

  it('uses historical Order.items snapshots instead of current Product.price', async () => {
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 10_000,
      items: [
        {
          productId: productAId,
          title: 'Snapshotted Phone',
          unitPrice: 10_000,
          quantity: 1,
          lineTotal: 10_000,
        },
      ],
    });
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 6_000,
      items: [
        {
          productId: productBId,
          title: 'Snapshotted Accessory',
          unitPrice: 3_000,
          quantity: 2,
          lineTotal: 6_000,
        },
      ],
    });

    const beforeProduct = await ProductModel.findById(productAId).lean().exec();
    const beforeSold = beforeProduct?.soldQuantity;
    const beforePrice = beforeProduct?.price;
    const beforeOrders = await OrderModel.find({ sellerId: sellerAId }).lean().exec();
    const beforeTotals = beforeOrders.map((order) => order.total);

    const res = await summary();
    expect(res.body.data.totalSales).toBe(16_000);
    expect(res.body.data.productSales).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: String(productAId),
          title: 'Snapshotted Phone',
          unitsSold: 1,
          salesAmount: 10_000,
        }),
        expect.objectContaining({
          productId: String(productBId),
          title: 'Snapshotted Accessory',
          unitsSold: 2,
          salesAmount: 6_000,
        }),
      ]),
    );
    expect(res.body.data.productSales[0].salesAmount).toBeGreaterThanOrEqual(
      res.body.data.productSales[1].salesAmount,
    );

    const afterProduct = await ProductModel.findById(productAId).lean().exec();
    expect(afterProduct?.price).toBe(beforePrice);
    expect(afterProduct?.price).toBe(999_999);
    expect(afterProduct?.soldQuantity).toBe(beforeSold);
    const afterOrders = await OrderModel.find({ sellerId: sellerAId }).lean().exec();
    expect(afterOrders.map((order) => order.total)).toEqual(beforeTotals);
    expect(afterOrders).toHaveLength(beforeOrders.length);
  });

  it('returns AOV 0 when there are no recognized orders', async () => {
    await createOrder({
      sellerId: sellerAId,
      status: 'cancelled',
      paymentStatus: 'succeeded',
      total: 4_000,
      items: [
        {
          productId: productAId,
          title: 'Cancelled only',
          unitPrice: 4_000,
          quantity: 1,
          lineTotal: 4_000,
        },
      ],
    });

    const res = await summary();
    expect(res.body.data.totalSales).toBe(0);
    expect(res.body.data.orderCount).toBe(0);
    expect(res.body.data.unitsSold).toBe(0);
    expect(res.body.data.averageOrderValue).toBe(0);
    expect(res.body.data.cancelledOrderCount).toBe(1);
    expect(res.body.data.cancelledAmount).toBe(4_000);
    expect(Number.isFinite(res.body.data.averageOrderValue)).toBe(true);
  });

  it('aggregates daily sales in Asia/Yangon and ignores orders outside last7Days', async () => {
    const today = yangonYmd(new Date());
    const eightDaysStart = startOfYangonDay(addCalendarDays(today, -8));
    const todayStart = startOfYangonDay(today);

    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 7_000,
      createdAt: new Date(todayStart.getTime() + 60 * 60 * 1000),
      items: [
        {
          productId: productAId,
          title: 'Today',
          unitPrice: 7_000,
          quantity: 1,
          lineTotal: 7_000,
        },
      ],
    });
    await createOrder({
      sellerId: sellerAId,
      status: 'confirmed',
      paymentStatus: 'succeeded',
      total: 3_000,
      createdAt: eightDaysStart,
      items: [
        {
          productId: productAId,
          title: 'Too old',
          unitPrice: 3_000,
          quantity: 1,
          lineTotal: 3_000,
        },
      ],
    });

    const res = await summary({ range: 'last7Days' });
    expect(res.status).toBe(200);
    expect(res.body.data.range).toBe('last7Days');
    expect(res.body.data.totalSales).toBe(7_000);
    expect(res.body.data.dailySales).toHaveLength(7);
    const todayRow = (res.body.data.dailySales as Array<{ date: string; sales: number }>).find(
      (row) => row.sales === 7_000,
    );
    expect(todayRow).toBeTruthy();
    expect(res.body.data.dailySales.every((row: { sales: number }) => row.sales === 0 || row.sales === 7_000)).toBe(
      true,
    );
  });

  it('includes recent recognized orders for reuse of seller order detail', async () => {
    const order = await createOrder({
      sellerId: sellerAId,
      status: 'shipped',
      paymentStatus: 'succeeded',
      total: 11_000,
      items: [
        {
          productId: productAId,
          title: 'Recent',
          unitPrice: 11_000,
          quantity: 1,
          lineTotal: 11_000,
        },
      ],
    });

    const res = await summary();
    expect(res.body.data.recentOrders).toHaveLength(1);
    expect(res.body.data.recentOrders[0]).toMatchObject({
      id: String(order._id),
      orderNumber: order.orderNumber,
      total: 11_000,
      status: 'shipped',
    });
  });

  it('does not expose admin revenue fields or mutate commerce documents', async () => {
    const res = await summary();
    expect(res.body.data).not.toHaveProperty('subscriptionRevenue');
    expect(res.body.data).not.toHaveProperty('flashDropRevenue');
    expect(res.body.data.totalSales).toBe(0);
    expect(await ProductModel.countDocuments({ sellerId: sellerAId })).toBe(2);
  });
});
