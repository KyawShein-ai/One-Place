import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

vi.mock('../src/modules/flash-drops/flash-drop-pricing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/flash-drops/flash-drop-pricing')>();
  return {
    ...actual,
    findActiveFlashDropMap: async () => new Map(),
  };
});

vi.mock('../src/modules/products/product.repository', () => {
  class MockProductRepository {
    async findMany(_filter: Record<string, unknown>) {
      return {
        items: [
          {
            _id: { toString: () => '000000000000000000000001' },
            title: 'Test Product',
            description: 'A test product',
            price: 100,
            category: 'electronics',
            condition: 'used',
            images: [],
            sellerId: { _id: { toString: () => '000000000000000000000002' }, fullName: 'Seller One', profileImageUrl: null, sellerVerification: { status: 'verified' } },
            location: null,
            address: null,
            city: 'Test City',
            tags: [],
            status: 'active',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
        total: 1,
        page: 1,
        totalPages: 1,
        limit: 20,
      };
    }

    async findById(id: string) {
      if (id === '000000000000000000000001') {
        return {
          _id: { toString: () => id },
          title: 'Test Product',
          description: 'A test product',
          price: 100,
          category: 'electronics',
          condition: 'used',
          images: [],
          sellerId: { _id: { toString: () => '000000000000000000000002' }, fullName: 'Seller One', profileImageUrl: null, sellerVerification: { status: 'verified' } },
          location: null,
          address: null,
          city: 'Test City',
          tags: [],
          status: 'active',
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      }
      return null;
    }

    async findNearby(_longitude: number, _latitude: number, _maxDistance: number, _limit: number) {
      return [
        {
          _id: { toString: () => '000000000000000000000003' },
          title: 'Nearby Product',
          description: 'Nearby',
          price: 50,
          category: 'misc',
          condition: 'used',
          images: [],
          sellerId: { _id: { toString: () => '000000000000000000000004' }, fullName: 'Nearby Seller', profileImageUrl: null, sellerVerification: { status: 'verified' } },
          location: null,
          address: null,
          city: 'NearTown',
          tags: [],
          status: 'active',
          distanceMeters: 2400,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];
    }

    async findNearbySellers(_longitude: number, _latitude: number, _maxDistance: number, _limit: number) {
      return [
        {
          _id: { toString: () => '000000000000000000000004' },
          fullName: 'Nearby Seller',
          profileImageUrl: null,
          sellerVerification: { status: 'verified' },
          activeProductCount: 1,
          distanceMeters: 2400,
        },
      ];
    }

    async incrementViewCount(_id: string) {
      return undefined;
    }
  }

  return { ProductRepository: MockProductRepository };
});

describe('Products public API', () => {
  it('lists products', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/products').send({});
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    expect(res.body.data.items[0]).toHaveProperty('title', 'Test Product');
  });

  it('returns product detail for existing id', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/products/000000000000000000000001').send({});
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(res.body.data).toHaveProperty('title', 'Test Product');
  });

  it('returns 400 for nearby without coords', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/products/nearby').expect(400);
    expect(res.body).toHaveProperty('success', false);
    expect(res.body).toHaveProperty('error');
  });

  it('returns nearby products when coords provided', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/products/nearby?longitude=96.1&latitude=16.8').send({});
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty('title', 'Nearby Product');
    expect(res.body.data[0]).toHaveProperty('distanceMeters', 2400);
  });

  it('returns nearby sellers when coords provided', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/products/nearby-sellers?longitude=96.1&latitude=16.8').send({});
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data[0]).toHaveProperty('fullName', 'Nearby Seller');
    expect(res.body.data[0]).toHaveProperty('distanceMeters', 2400);
  });
});
