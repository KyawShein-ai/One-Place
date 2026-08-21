import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';

vi.mock('../src/modules/queue/queue.service', () => ({
  queueService: {
    enqueueProductMatch: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Alerts API', () => {
  const app = createApp();

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
  });

  it('rejects unauthenticated alert list', async () => {
    const res = await request(app).get('/api/v1/alerts');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects invalid create payload', async () => {
    const res = await request(app)
      .post('/api/v1/alerts')
      .set('Authorization', 'Bearer invalid')
      .send({ name: 'a', query: 'x' });
    expect([400, 401]).toContain(res.status);
  });

  it('requires authentication for notification settings', async () => {
    const res = await request(app).get('/api/v1/notifications/settings');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('requires authentication for the notification inbox', async () => {
    const list = await request(app).get('/api/v1/notifications/receipts');
    expect(list.status).toBe(401);
    expect(list.body.success).toBe(false);

    const markOne = await request(app).patch(
      '/api/v1/notifications/receipts/64a000000000000000000001/read',
    );
    expect(markOne.status).toBe(401);
    expect(markOne.body.success).toBe(false);

    const markAll = await request(app).post('/api/v1/notifications/receipts/read-all');
    expect(markAll.status).toBe(401);
    expect(markAll.body.success).toBe(false);
  });
});
