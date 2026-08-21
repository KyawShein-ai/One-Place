import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { CategoryModel } from '../src/modules/categories/category.model';
import { FlashDropModel } from '../src/modules/flash-drops/flash-drop.model';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import { ProductService } from '../src/modules/products/product.service';
import { UserModel } from '../src/modules/users/user.model';

const sellerAId = new Types.ObjectId();
const sellerBId = new Types.ObjectId();
const sellerCId = new Types.ObjectId();
const buyerId = new Types.ObjectId();

const origin = { type: 'Point' as const, coordinates: [96.1951, 16.8409] as [number, number] };
const nearFiveKm = { type: 'Point' as const, coordinates: [96.242, 16.8409] as [number, number] };
const fartherFifteenKm = { type: 'Point' as const, coordinates: [96.336, 16.8409] as [number, number] };
const outsideSixtyKm = { type: 'Point' as const, coordinates: [96.76, 16.8409] as [number, number] };

const LIST_PRICE = 1_800_000;

let mongo: MongoMemoryServer;
let productService: ProductService;

async function createProduct(overrides: Record<string, unknown> = {}) {
  return ProductModel.create({
    title: 'Reference phone listing item',
    description: 'A genuine phone listing used for alternatives tests',
    price: LIST_PRICE,
    category: 'electronics',
    condition: 'used',
    images: [],
    sellerId: sellerBId,
    tags: [],
    quantity: 2,
    soldQuantity: 0,
    status: 'active',
    ...overrides,
  });
}

async function createFlash(productId: Types.ObjectId, flashPrice: number) {
  const now = new Date();
  return FlashDropModel.create({
    sellerId: sellerBId,
    productId,
    packageId: new Types.ObjectId(),
    packageCode: 'test',
    packageName: 'Test pack',
    durationHours: 24,
    amount: 1000,
    currency: 'MMK',
    originalPrice: LIST_PRICE,
    discountPercent: 20,
    discountAmount: 360_000,
    flashPrice,
    status: 'active',
    startsAt: new Date(now.getTime() - 60_000),
    endsAt: new Date(now.getTime() + 60 * 60_000),
    promotionPriority: 1,
    notificationPriority: 1,
  });
}

function idsOf(items: Array<{ id: string }>): string[] {
  return items.map((item) => item.id);
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await ProductModel.syncIndexes();
  await CategoryModel.create({
    name: 'Electronics',
    slug: 'electronics',
    isActive: true,
    sortOrder: 0,
  });
  await UserModel.create([
    {
      _id: sellerAId,
      fullName: 'Seller A',
      email: 'seller-a-alt@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      verifiedEmail: true,
    },
    {
      _id: sellerBId,
      fullName: 'Seller B',
      email: 'seller-b-alt@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
    {
      _id: sellerCId,
      fullName: 'Seller C',
      email: 'seller-c-alt@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      verifiedEmail: true,
    },
    {
      _id: buyerId,
      fullName: 'Buyer Alt',
      email: 'buyer-alt@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
  ]);
  productService = new ProductService(new ProductRepository());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([ProductModel.deleteMany({}), FlashDropModel.deleteMany({})]);
});

describe('GET /api/v1/products/:id/alternatives', () => {
  it('returns 404 for an unknown product', async () => {
    const app = createApp();
    const res = await request(app).get(
      `/api/v1/products/${new Types.ObjectId().toString()}/alternatives`,
    );
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('returns 404 when the current product is deleted', async () => {
    const product = await createProduct({ sellerId: sellerAId, status: 'deleted' });
    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(product._id)}/alternatives`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('excludes the current product and its seller from similar', async () => {
    const current = await createProduct({
      sellerId: sellerAId,
      title: 'Current listing phone item',
    });
    await createProduct({
      sellerId: sellerAId,
      title: 'Same seller other listing phone',
    });
    const other = await createProduct({
      sellerId: sellerBId,
      title: 'Other seller similar phone item',
    });

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    expect(res.status).toBe(200);
    const similarIds = idsOf(res.body.data.similar);
    expect(similarIds).not.toContain(String(current._id));
    expect(similarIds).toEqual([String(other._id)]);
    expect(res.body.data.similar.every((item: { seller: { id: string } }) => item.seller.id !== String(sellerAId))).toBe(
      true,
    );
  });

  it('includes the same category and excludes a different category', async () => {
    const current = await createProduct({ sellerId: sellerAId, category: 'electronics' });
    const same = await createProduct({
      sellerId: sellerBId,
      category: 'electronics',
      title: 'Same category phone listing item',
    });
    await createProduct({
      sellerId: sellerBId,
      category: 'fashion',
      title: 'Fashion jacket listing item xx',
    });

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    const similarIds = idsOf(res.body.data.similar);
    expect(similarIds).toContain(String(same._id));
    expect(res.body.data.similar.every((item: { category: string }) => item.category === 'electronics')).toBe(true);
  });

  it('includes list prices inside ±20% and excludes prices outside the band', async () => {
    const current = await createProduct({ sellerId: sellerAId, price: LIST_PRICE });
    const insideLow = await createProduct({
      sellerId: sellerBId,
      price: 1_440_000,
      title: 'Inside low similar phone item',
    });
    const insideHigh = await createProduct({
      sellerId: sellerCId,
      price: 2_160_000,
      title: 'Inside high similar phone item',
    });
    await createProduct({
      sellerId: sellerBId,
      price: 1_439_999,
      title: 'Below band similar phone item',
    });
    await createProduct({
      sellerId: sellerCId,
      price: 2_160_001,
      title: 'Above band similar phone item',
    });

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    const similarIds = idsOf(res.body.data.similar);
    expect(similarIds).toEqual(expect.arrayContaining([String(insideLow._id), String(insideHigh._id)]));
    expect(similarIds).toHaveLength(2);
  });

  it('includes active and sold browse listings and excludes paused and deleted candidates', async () => {
    const current = await createProduct({ sellerId: sellerAId });
    const active = await createProduct({
      sellerId: sellerBId,
      status: 'active',
      title: 'Active similar phone listing xx',
    });
    const sold = await createProduct({
      sellerId: sellerCId,
      status: 'sold',
      quantity: 0,
      title: 'Sold similar phone listing item',
    });
    await createProduct({
      sellerId: sellerBId,
      status: 'paused',
      title: 'Paused similar phone listing xx',
    });
    await createProduct({
      sellerId: sellerCId,
      status: 'deleted',
      title: 'Deleted similar phone listing x',
    });

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    const similarIds = idsOf(res.body.data.similar);
    expect(similarIds).toEqual(expect.arrayContaining([String(active._id), String(sold._id)]));
    expect(similarIds).toHaveLength(2);
  });

  it('hard-caps similar at 8 newest listings', async () => {
    const current = await createProduct({ sellerId: sellerAId });
    const created: string[] = [];
    const base = Date.now();
    for (let i = 0; i < 10; i += 1) {
      const item = await createProduct({
        sellerId: i % 2 === 0 ? sellerBId : sellerCId,
        title: `Similar cap phone listing ${i} xx`,
      });
      await ProductModel.updateOne(
        { _id: item._id },
        { $set: { createdAt: new Date(base + i * 1000) } },
      );
      created.push(String(item._id));
    }

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    expect(res.body.data.similar).toHaveLength(8);
    expect(idsOf(res.body.data.similar)).toEqual(created.slice(-8).reverse());
  });

  it('returns nearby using the current product coordinates, nearest first, and excludes far/self/seller', async () => {
    const current = await createProduct({
      sellerId: sellerAId,
      location: origin,
      title: 'Origin phone listing item xx',
    });
    const nearest = await createProduct({
      sellerId: sellerBId,
      location: nearFiveKm,
      title: 'Nearest nearby phone listing xx',
      category: 'fashion',
      price: 10,
    });
    const farther = await createProduct({
      sellerId: sellerCId,
      location: fartherFifteenKm,
      title: 'Farther nearby phone listing x',
      category: 'fashion',
      price: 10,
    });
    const outside = await createProduct({
      sellerId: sellerBId,
      location: outsideSixtyKm,
      title: 'Outside nearby phone listing x',
      category: 'fashion',
      price: 10,
    });
    await createProduct({
      sellerId: sellerAId,
      location: nearFiveKm,
      title: 'Own seller nearby phone listing',
      category: 'fashion',
      price: 10,
    });

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    expect(res.status).toBe(200);
    const nearby = res.body.data.nearby as Array<{
      id: string;
      distanceMeters: number;
      seller: { id: string };
    }>;
    expect(idsOf(nearby)).toEqual([String(nearest._id), String(farther._id)]);
    expect(nearby[0].distanceMeters).toBeLessThan(nearby[1].distanceMeters);
    expect(idsOf(nearby)).not.toContain(String(current._id));
    expect(idsOf(nearby)).not.toContain(String(outside._id));
    expect(nearby.every((item) => item.seller.id !== String(sellerAId))).toBe(true);
  });

  it('hard-caps nearby at 8', async () => {
    const current = await createProduct({
      sellerId: sellerAId,
      location: origin,
      title: 'Origin cap phone listing item',
    });
    for (let i = 0; i < 10; i += 1) {
      await createProduct({
        sellerId: sellerBId,
        location: nearFiveKm,
        title: `Nearby cap phone listing ${i} xxx`,
        category: 'fashion',
        price: 10,
      });
    }

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    expect(res.body.data.nearby).toHaveLength(8);
  });

  it('returns an empty nearby list when the current product has no location', async () => {
    const current = await createProduct({ sellerId: sellerAId, location: undefined });
    await createProduct({
      sellerId: sellerBId,
      location: origin,
      title: 'Should not appear nearby listing',
    });

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    expect(res.status).toBe(200);
    expect(res.body.data.nearby).toEqual([]);
  });

  it('attaches the existing Flash Drop overlay to returned DTOs', async () => {
    const current = await createProduct({ sellerId: sellerAId });
    const similar = await createProduct({
      sellerId: sellerBId,
      title: 'Flashed similar phone listing x',
    });
    await createFlash(similar._id as Types.ObjectId, 1_200_000);

    const app = createApp();
    const res = await request(app).get(`/api/v1/products/${String(current._id)}/alternatives`);
    expect(res.status).toBe(200);
    expect(res.body.data.similar[0].id).toBe(String(similar._id));
    expect(res.body.data.similar[0].flashDrop).toMatchObject({
      flashPrice: 1_200_000,
      discountPercent: 20,
    });
  });

  it('succeeds without authentication and ignores client-supplied filters', async () => {
    const current = await createProduct({ sellerId: sellerAId, category: 'electronics', price: LIST_PRICE });
    const similar = await createProduct({
      sellerId: sellerBId,
      category: 'electronics',
      price: LIST_PRICE,
      title: 'Unauth similar phone listing x',
    });
    await createProduct({
      sellerId: sellerCId,
      category: 'fashion',
      price: 10,
      title: 'Should not leak via query params',
    });

    const app = createApp();
    const res = await request(app).get(
      `/api/v1/products/${String(current._id)}/alternatives?category=fashion&minPrice=1&maxPrice=20&sellerId=${String(sellerCId)}`,
    );
    expect(res.status).toBe(200);
    expect(idsOf(res.body.data.similar)).toEqual([String(similar._id)]);
  });

  it('keeps GET /products/:id and GET /products/nearby working', async () => {
    const current = await createProduct({
      sellerId: sellerAId,
      location: origin,
      title: 'Detail phone listing item xxx',
    });
    const nearby = await createProduct({
      sellerId: sellerBId,
      location: nearFiveKm,
      title: 'Public nearby phone listing xx',
    });

    const app = createApp();
    const detail = await request(app).get(`/api/v1/products/${String(current._id)}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(String(current._id));
    expect(detail.body.data.title).toBe('Detail phone listing item xxx');

    const nearbyRes = await request(app).get(
      `/api/v1/products/nearby?longitude=${origin.coordinates[0]}&latitude=${origin.coordinates[1]}`,
    );
    expect(nearbyRes.status).toBe(200);
    expect(Array.isArray(nearbyRes.body.data)).toBe(true);
    expect(idsOf(nearbyRes.body.data)).toEqual(expect.arrayContaining([String(current._id), String(nearby._id)]));
  });

  it('does not change existing nearby self-exclusion for the authenticated seller', async () => {
    const own = await createProduct({
      sellerId: sellerAId,
      location: origin,
      title: 'Own nearby tab phone listing',
    });
    const other = await createProduct({
      sellerId: sellerBId,
      location: nearFiveKm,
      title: 'Other nearby tab phone listing',
    });

    const asSeller = await productService.getNearbyProducts(
      {
        longitude: origin.coordinates[0],
        latitude: origin.coordinates[1],
        maxDistance: 50_000,
        limit: 20,
      },
      String(sellerAId),
    );
    expect(asSeller.every((item) => item.seller.id !== String(sellerAId) && item.id !== String(own._id))).toBe(true);
    expect(asSeller.some((item) => item.id === String(other._id))).toBe(true);

    const asBuyer = await productService.getNearbyProducts(
      {
        longitude: origin.coordinates[0],
        latitude: origin.coordinates[1],
        maxDistance: 50_000,
        limit: 20,
      },
      String(buyerId),
    );
    expect(asBuyer.some((item) => item.id === String(own._id))).toBe(true);
    expect(asBuyer.some((item) => item.id === String(other._id))).toBe(true);
  });
});
