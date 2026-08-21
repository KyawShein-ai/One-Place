import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { decodeInboxCursor, encodeInboxCursor } from '../src/modules/notifications/notification-inbox.cursor';
import { NotificationReceiptModel } from '../src/modules/notifications/notification-receipt.model';
import { NotificationService } from '../src/modules/notifications/notification.service';

const ownerId = new Types.ObjectId();
const otherId = new Types.ObjectId();
const alertId = new Types.ObjectId();
const productId = new Types.ObjectId();

let mongo: MongoMemoryServer;
let service: NotificationService;

async function createReceipt(overrides: Record<string, unknown> = {}) {
  return NotificationReceiptModel.create({
    userId: ownerId,
    alertId,
    productId,
    dedupeKey: `push:alert:${alertId}:product:${new Types.ObjectId()}`,
    title: 'Match found',
    body: 'A listing matches your alert',
    score: 0.9,
    status: 'sent',
    deliveredTokenFingerprints: ['abc123fingerprint'],
    ...overrides,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  service = new NotificationService();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await NotificationReceiptModel.deleteMany({});
});

describe('Notification inbox', () => {
  it('lists only the authenticated user receipts and hides token fingerprints', async () => {
    const mine = await createReceipt({ title: 'Mine', status: 'queued' });
    await createReceipt({
      userId: otherId,
      title: 'Other',
      status: 'sent',
      dedupeKey: `other:${new Types.ObjectId()}`,
    });
    await createReceipt({ title: 'Failed mine', status: 'failed' });

    const page = await service.listInbox(ownerId.toString(), { limit: 30 });
    expect(page.items).toHaveLength(2);
    expect(page.items.map((item) => item.title).sort()).toEqual(['Failed mine', 'Mine']);
    expect(page.items.every((item) => item.alertId === String(alertId))).toBe(true);
    expect(page.unreadCount).toBe(2);
    expect(JSON.stringify(page)).not.toContain('fingerprint');
    expect(JSON.stringify(page)).not.toContain('deliveredToken');
    expect(page.items.find((item) => item.id === String(mine._id))?.status).toBe('queued');
  });

  it('paginates newest-first with a stable createdAt/_id cursor', async () => {
    const sameTime = new Date('2026-04-01T12:00:00.000Z');
    const older = await createReceipt({
      title: 'Older',
      createdAt: new Date('2026-03-01T12:00:00.000Z'),
    });
    const firstSame = await createReceipt({ title: 'Same A', createdAt: sameTime });
    const secondSame = await createReceipt({ title: 'Same B', createdAt: sameTime });

    const page1 = await service.listInbox(ownerId.toString(), { limit: 1 });
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).toBeTruthy();
    expect(page1.unreadCount).toBe(3);

    const page2 = await service.listInbox(ownerId.toString(), {
      limit: 1,
      cursor: page1.nextCursor!,
    });
    const page3 = await service.listInbox(ownerId.toString(), {
      limit: 1,
      cursor: page2.nextCursor!,
    });

    const ids = [...page1.items, ...page2.items, ...page3.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[2]).toBe(String(older._id));
    expect(ids.slice(0, 2).sort()).toEqual([String(firstSame._id), String(secondSame._id)].sort());
    expect(page3.nextCursor).toBeNull();
  });

  it('rejects an invalid cursor without leaking other users', async () => {
    await createReceipt({ userId: otherId, dedupeKey: `other:${new Types.ObjectId()}` });
    await expect(service.listInbox(ownerId.toString(), { cursor: 'not-a-cursor' })).rejects.toMatchObject({
      code: 'INVALID_CURSOR',
      statusCode: 400,
    });
  });

  it('marks one receipt as read without changing another user receipt', async () => {
    const mine = await createReceipt({ title: 'Unread mine' });
    const other = await createReceipt({
      userId: otherId,
      title: 'Unread other',
      dedupeKey: `other:${new Types.ObjectId()}`,
    });

    const marked = await service.markRead(ownerId.toString(), String(mine._id));
    expect(marked.read).toBe(true);
    expect(marked.readAt).toBeInstanceOf(Date);

    const again = await service.markRead(ownerId.toString(), String(mine._id));
    expect(again.readAt?.getTime()).toBe(marked.readAt?.getTime());

    await expect(service.markRead(ownerId.toString(), String(other._id))).rejects.toMatchObject({
      code: 'NOTIFICATION_NOT_FOUND',
      statusCode: 404,
    });
    await expect(service.markRead(otherId.toString(), String(mine._id))).rejects.toMatchObject({
      code: 'NOTIFICATION_NOT_FOUND',
      statusCode: 404,
    });

    const otherDoc = await NotificationReceiptModel.findById(other._id).lean().exec();
    expect(otherDoc?.readAt).toBeUndefined();

    const page = await service.listInbox(ownerId.toString());
    expect(page.unreadCount).toBe(0);
    expect(page.items[0].read).toBe(true);
  });

  it('marks all unread receipts for the owner only', async () => {
    await createReceipt({ title: 'A' });
    await createReceipt({ title: 'B' });
    await createReceipt({
      userId: otherId,
      title: 'Other',
      dedupeKey: `other:${new Types.ObjectId()}`,
    });

    const first = await service.markAllRead(ownerId.toString());
    expect(first.markedCount).toBe(2);
    const second = await service.markAllRead(ownerId.toString());
    expect(second.markedCount).toBe(0);

    const ownerPage = await service.listInbox(ownerId.toString());
    expect(ownerPage.unreadCount).toBe(0);
    expect(ownerPage.items.every((item) => item.read)).toBe(true);

    const otherPage = await service.listInbox(otherId.toString());
    expect(otherPage.unreadCount).toBe(1);
    expect(otherPage.items[0].read).toBe(false);
  });

  it('keeps queued, sent, and failed receipts visible', async () => {
    await createReceipt({ title: 'Queued', status: 'queued' });
    await createReceipt({ title: 'Sent', status: 'sent' });
    await createReceipt({ title: 'Failed', status: 'failed' });

    const page = await service.listInbox(ownerId.toString());
    expect(page.items.map((item) => item.status).sort()).toEqual(['failed', 'queued', 'sent']);
  });

  it('encodes and decodes inbox cursors', () => {
    const id = new Types.ObjectId();
    const createdAt = new Date('2026-08-01T00:00:00.000Z');
    const encoded = encodeInboxCursor(createdAt, id);
    const decoded = decodeInboxCursor(encoded);
    expect(decoded.id.toString()).toBe(id.toString());
    expect(decoded.createdAt.toISOString()).toBe(createdAt.toISOString());
  });
});
