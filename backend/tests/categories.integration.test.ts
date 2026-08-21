import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

vi.mock('../src/modules/categories/category.repository', () => {
  const categories = [
    {
      _id: { toString: () => '0000000000000000000000c1' },
      name: 'Electronics',
      slug: 'electronics',
      icon: '📱',
      isActive: true,
      sortOrder: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: { toString: () => '0000000000000000000000c2' },
      name: 'Vehicles',
      slug: 'vehicles',
      icon: '🚗',
      isActive: true,
      sortOrder: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  class MockCategoryRepository {
    async findAll() {
      return categories;
    }

    async findBySlug(slug: string) {
      return categories.find((item) => item.slug === slug) ?? null;
    }

    async create(input: Record<string, unknown>) {
      return {
        _id: { toString: () => '0000000000000000000000c3' },
        isActive: true,
        sortOrder: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...input,
      };
    }

    async count() {
      return categories.length;
    }

    async updateBySlug(slug: string, update: Record<string, unknown>) {
      const existing = categories.find((item) => item.slug === slug);
      if (!existing) return null;
      return { ...existing, ...update };
    }

    async deleteBySlug(_slug: string) {
      return undefined;
    }
  }

  return { CategoryRepository: MockCategoryRepository };
});

describe('Categories API', () => {
  it('lists categories with id field', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/categories');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty('id');
    expect(res.body.data[0]).toHaveProperty('slug', 'electronics');
    expect(res.body.data[0]).toHaveProperty('name', 'Electronics');
  });

  it('returns category by slug', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/categories/vehicles');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('slug', 'vehicles');
    expect(res.body.data).toHaveProperty('id');
  });

  it('returns 404 for unknown category slug', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/categories/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
