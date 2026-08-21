import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureMongoIndexes } from '../src/config/database';
import { EXPECTED_MONGOOSE_MODELS } from '../src/config/mongoose-models';
import { BusinessProfileModel } from '../src/modules/business/business-profile.model';
import { CartModel } from '../src/modules/cart/cart.model';
import { FavoriteModel } from '../src/modules/favorites/favorite.model';
import { NotificationReceiptModel } from '../src/modules/notifications/notification-receipt.model';
import { OrderModel } from '../src/modules/orders/order.model';
import { ProductModel } from '../src/modules/products/product.model';
import { ReviewModel } from '../src/modules/reviews/review.model';
import { UserModel } from '../src/modules/users/user.model';

function indexNames(indexes: Array<{ name?: string }>): string[] {
  return indexes.map((index) => index.name).filter((name): name is string => Boolean(name));
}

function hasKey(
  indexes: Array<{ key?: Record<string, unknown>; unique?: boolean }>,
  expected: Record<string, unknown>,
  unique?: boolean,
): boolean {
  return indexes.some((index) => {
    const key = index.key ?? {};
    const keysMatch =
      Object.keys(expected).length === Object.keys(key).length &&
      Object.entries(expected).every(([field, value]) => key[field] === value);
    if (!keysMatch) return false;
    if (unique === undefined) return true;
    return Boolean(index.unique) === unique;
  });
}

let mongo: MongoMemoryServer;

describe('ensureMongoIndexes', () => {
  beforeAll(async () => {
    mongoose.set('autoIndex', false);
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri(), { autoIndex: false });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  it('creates declared unique, geo, and text indexes without dropping extras', async () => {
    await ensureMongoIndexes();
    expect(mongoose.modelNames()).toEqual(expect.arrayContaining([...EXPECTED_MONGOOSE_MODELS]));

    const productIndexes = await ProductModel.collection.indexes();
    expect(indexNames(productIndexes)).toContain('product_text_search');
    expect(hasKey(productIndexes, { location: '2dsphere' })).toBe(true);
    expect(hasKey(productIndexes, { sellerId: 1, status: 1, createdAt: -1 })).toBe(true);

    const userIndexes = await UserModel.collection.indexes();
    expect(hasKey(userIndexes, { email: 1 }, true)).toBe(true);

    const cartIndexes = await CartModel.collection.indexes();
    expect(hasKey(cartIndexes, { buyerId: 1 }, true)).toBe(true);

    const favoriteIndexes = await FavoriteModel.collection.indexes();
    expect(hasKey(favoriteIndexes, { userId: 1, productId: 1 }, true)).toBe(true);

    const { ListingWatchModel } = await import('../src/modules/watches/listing-watch.model');
    const watchIndexes = await ListingWatchModel.collection.indexes();
    expect(hasKey(watchIndexes, { userId: 1, productId: 1 }, true)).toBe(true);
    expect(hasKey(watchIndexes, { productId: 1, userId: 1 })).toBe(true);
    expect(hasKey(watchIndexes, { userId: 1, createdAt: -1 })).toBe(true);

    const orderIndexes = await OrderModel.collection.indexes();
    expect(hasKey(orderIndexes, { orderNumber: 1 }, true)).toBe(true);
    expect(hasKey(orderIndexes, { checkoutSessionId: 1 }, true)).toBe(true);

    const reviewIndexes = await ReviewModel.collection.indexes();
    expect(indexNames(reviewIndexes)).toContain('review_one_per_user_product');

    const storeIndexes = await BusinessProfileModel.collection.indexes();
    expect(hasKey(storeIndexes, { userId: 1 }, true)).toBe(true);
    expect(hasKey(storeIndexes, { location: '2dsphere' })).toBe(true);

    const receiptIndexes = await NotificationReceiptModel.collection.indexes();
    expect(hasKey(receiptIndexes, { dedupeKey: 1 }, true)).toBe(true);
    expect(hasKey(receiptIndexes, { userId: 1, createdAt: -1, _id: -1 })).toBe(true);
    expect(hasKey(receiptIndexes, { userId: 1, readAt: 1, createdAt: -1 })).toBe(true);

    await ProductModel.collection.createIndex(
      { viewCount: 1 },
      { name: 'manual_extra_viewCount' },
    );

    await ensureMongoIndexes();

    const productIndexesAfter = await ProductModel.collection.indexes();
    expect(indexNames(productIndexesAfter)).toContain('manual_extra_viewCount');
    expect(indexNames(productIndexesAfter)).toContain('product_text_search');
  });
});
