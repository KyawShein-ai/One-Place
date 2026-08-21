import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

const productId = '64a000000000000000000001';
const sellerId = '64a000000000000000000002';
const missingProductId = '64a000000000000000000099';
const buyerId = '64a000000000000000000003';

const mockProduct = {
  _id: { toString: () => productId },
  title: 'Favorite Phone',
  description: 'A phone worth saving',
  price: 250,
  category: 'electronics',
  condition: 'used',
  images: [],
  sellerId: {
    _id: { toString: () => sellerId },
    fullName: 'Seller One',
    profileImageUrl: undefined,
    sellerVerification: { status: 'verified' },
  },
  location: undefined,
  address: undefined,
  city: 'Yangon',
  status: 'active',
  viewCount: 1,
  favoritesCount: 0,
  tags: ['phone'],
  createdAt: new Date(),
  updatedAt: new Date(),
};

vi.mock('../src/modules/products/product.repository', () => {
  class MockProductRepository {
    async findById(id: string) {
      if (id === productId) {
        return { ...mockProduct, _id: { toString: () => id } };
      }
      return null;
    }

    async updateFavoritesCount(_id: string, _delta: number) {
      return undefined;
    }

    async findMany() {
      return { items: [], total: 0, page: 1, totalPages: 0, limit: 20 };
    }

    async findBySellerId() {
      return { items: [mockProduct], total: 1 };
    }

    async findNearby() {
      return [];
    }

    async findNearbySellers() {
      return [];
    }

    async incrementViewCount() {
      return undefined;
    }

    async create() {
      return mockProduct;
    }

    async findByIdAndUpdate() {
      return mockProduct;
    }

    async findByIdAndDelete() {
      return undefined;
    }
  }

  return { ProductRepository: MockProductRepository };
});

vi.mock('../src/modules/flash-drops/flash-drop-pricing', () => ({
  findActiveFlashDropMap: async () => new Map(),
  resolveSaleUnitPrice: async (_productId: string, catalogPrice: number) => catalogPrice,
  calculateFlashDropPricing: () => ({
    originalPrice: 0,
    discountPercent: 0,
    discountAmount: 0,
    flashPrice: 0,
  }),
  isFlashDropLive: () => false,
}));

vi.mock('../src/modules/favorites/favorite.repository', () => {
  const store = new Map<string, { userId: string; productId: string }>();

  class MockFavoriteRepository {
    async findByUserAndProduct(userId: string, productIdValue: string) {
      const key = `${userId}:${productIdValue}`;
      return store.has(key) ? ({ userId, productId: productIdValue } as never) : null;
    }

    async create(userId: string, productIdValue: string) {
      store.set(`${userId}:${productIdValue}`, { userId, productId: productIdValue });
      return { userId, productId: productIdValue } as never;
    }

    async delete(userId: string, productIdValue: string) {
      return store.delete(`${userId}:${productIdValue}`);
    }

    async findProductsByUserId(userId: string, _page: number, _limit: number) {
      const items = [...store.values()]
        .filter((item) => item.userId === userId)
        .map(() => mockProduct);
      return { items, total: items.length };
    }
  }

  return { FavoriteRepository: MockFavoriteRepository };
});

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
      sub: buyerId,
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

describe('Favorites API', () => {
  it('adds a favorite', async () => {
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/favorites/${productId}`)
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('id', productId);
    expect(res.body.data).toHaveProperty('isFavorited', true);
  });

  it('lists favorites', async () => {
    const app = createApp();
    await request(app)
      .post(`/api/v1/favorites/${productId}`)
      .set('Authorization', 'Bearer test-token');

    const res = await request(app)
      .get('/api/v1/favorites')
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    expect(res.body.data.items[0]).toHaveProperty('isFavorited', true);
  });

  it('removes a favorite', async () => {
    const app = createApp();
    await request(app)
      .post(`/api/v1/favorites/${productId}`)
      .set('Authorization', 'Bearer test-token');

    const res = await request(app)
      .delete(`/api/v1/favorites/${productId}`)
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns 404 when favoriting missing product', async () => {
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/favorites/${missingProductId}`)
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

describe('Products my listings route', () => {
  it('serves GET /products/my before /:id', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/v1/products/my')
      .set('Authorization', 'Bearer test-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.items[0]).toHaveProperty('title', 'Favorite Phone');
  });
});
