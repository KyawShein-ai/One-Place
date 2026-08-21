import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { isHexObjectId } from '../../common/utils/object-id';
import { DeviceTokenRepository } from './device-token.repository';
import { FcmService, tokenFingerprint } from './fcm.service';
import { decodeInboxCursor, encodeInboxCursor } from './notification-inbox.cursor';
import {
  NotificationReceiptModel,
} from './notification-receipt.model';

const INBOX_SELECT =
  '_id alertId productId title body score status createdAt sentAt readAt';

export type NotificationInboxItem = {
  id: string;
  alertId: string;
  productId: string;
  title: string;
  body: string;
  score?: number;
  status: 'queued' | 'sent' | 'failed';
  createdAt: Date;
  sentAt: Date | null;
  readAt: Date | null;
  read: boolean;
};

export type NotificationInboxPage = {
  items: NotificationInboxItem[];
  unreadCount: number;
  nextCursor: string | null;
};

type ReceiptLean = {
  _id: Types.ObjectId;
  alertId?: Types.ObjectId | null;
  watchId?: Types.ObjectId | null;
  source?: 'alert' | 'watch';
  productId: Types.ObjectId;
  title: string;
  body: string;
  score?: number;
  status: 'queued' | 'sent' | 'failed';
  createdAt: Date;
  sentAt?: Date;
  readAt?: Date;
};

function requireUserObjectId(userId: string): Types.ObjectId {
  if (!isHexObjectId(userId)) {
    throw new AppError('Unauthorized request.', 401, 'UNAUTHORIZED');
  }
  return new Types.ObjectId(userId);
}

function toInboxItem(row: ReceiptLean): NotificationInboxItem {
  return {
    id: String(row._id),
    alertId: row.alertId ? String(row.alertId) : '',
    productId: String(row.productId),
    title: row.title,
    body: row.body,
    score: row.score,
    status: row.status,
    createdAt: row.createdAt,
    sentAt: row.sentAt ?? null,
    readAt: row.readAt ?? null,
    read: Boolean(row.readAt),
  };
}

export class NotificationService {
  constructor(
    private readonly deviceTokens = new DeviceTokenRepository(),
    private readonly fcm = new FcmService(),
  ) {}

  async registerToken(input: {
    userId: string;
    token: string;
    platform?: string;
    deviceId?: string;
    appVersion?: string;
  }): Promise<void> {
    try {
      await this.deviceTokens.upsertToken(input);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('already registered to a different account')) {
        throw new AppError(
          'This device notification token is already linked to another account.',
          409,
          'DEVICE_TOKEN_CONFLICT',
        );
      }
      throw error;
    }
    logger.info('[W3][FCM][TOKEN_REGISTER]', {
      userId: input.userId,
      platform: input.platform ?? 'unknown',
      tokenFingerprint: tokenFingerprint(input.token),
    });
  }

  async unregisterToken(userId: string, token: string): Promise<void> {
    await this.deviceTokens.removeToken(userId, token);
    logger.info('[W3][FCM][TOKEN_UNREGISTER]', {
      userId,
      tokenFingerprint: tokenFingerprint(token),
      result: 'deactivated',
    });
  }

  async sendAlertPush(input: {
    userId: string;
    productId: string;
    title: string;
    body: string;
    dedupeKey: string;
    alertId?: string;
    watchId?: string;
    source?: 'alert' | 'watch';
    score?: number;
    eventType?: string;
  }): Promise<void> {
    const receipt = await NotificationReceiptModel.findOne({ dedupeKey: input.dedupeKey })
      .select('deliveredTokenFingerprints')
      .lean()
      .exec();
    if (!receipt) throw new Error('Notification receipt is missing.');

    const delivered = new Set(receipt.deliveredTokenFingerprints ?? []);
    const activeTokens = await this.deviceTokens.listActiveTokens(input.userId);
    const tokens = activeTokens.filter((token) => !delivered.has(tokenFingerprint(token)));
    if (!tokens.length) {
      if (delivered.size > 0) {
        await NotificationReceiptModel.updateOne(
          { dedupeKey: input.dedupeKey },
          { $set: { status: 'sent', sentAt: new Date() } },
        ).exec();
        return;
      }
      await NotificationReceiptModel.updateOne(
        { dedupeKey: input.dedupeKey },
        { $set: { status: 'failed' } },
      ).exec();
      // Complete without throw: burning SEND_PUSH retries when the user has no
      // active token only floods the queue. Future matches will send normally.
      logger.warn('[W3][FCM][SEND_FAILURE] no active tokens; completed as failed', {
        userId: input.userId,
        dedupeKey: input.dedupeKey,
      });
      return;
    }

    const source = input.source === 'watch' ? 'watch' : 'alert';
    const result = await this.fcm.send({
      tokens,
      title: input.title,
      body: input.body,
      data:
        source === 'watch'
          ? {
              type: 'LISTING_WATCH',
              watchId: input.watchId ?? '',
              productId: input.productId,
              eventType: input.eventType ?? '',
              alertId: input.alertId ?? '',
              notificationKey: tokenFingerprint(input.dedupeKey),
              title: input.title,
              body: input.body,
              link: `oneplace://product/${input.productId}`,
            }
          : {
              type: 'ALERT_MATCH',
              alertId: input.alertId ?? '',
              productId: input.productId,
              score: String(input.score ?? ''),
              notificationKey: tokenFingerprint(input.dedupeKey),
              title: input.title,
              body: input.body,
              link: `oneplace://product/${input.productId}`,
            },
      notificationTag: `${source === 'watch' ? 'watch' : 'match'}-${tokenFingerprint(input.dedupeKey)}`,
    });

    if (result.invalidTokens.length) {
      await this.deviceTokens.deactivateTokens(result.invalidTokens);
    }

    if (result.successfulTokens.length > 0) {
      await NotificationReceiptModel.updateOne(
        { dedupeKey: input.dedupeKey },
        {
          $addToSet: {
            deliveredTokenFingerprints: {
              $each: result.successfulTokens.map(tokenFingerprint),
            },
          },
          $set: { status: result.retryableTokens.length > 0 ? 'queued' : 'sent' },
          ...(result.retryableTokens.length === 0 && { $currentDate: { sentAt: true } }),
        },
      ).exec();
    }

    if (result.retryableTokens.length > 0) {
      throw new Error(
        `FCM delivery has retryable failures (successes=${result.successCount}, retryable=${result.retryableTokens.length}).`,
      );
    }

    if (result.successCount > 0) {
      return;
    }

    await NotificationReceiptModel.updateOne(
      { dedupeKey: input.dedupeKey },
      { $set: { status: 'failed' } },
    ).exec();

    throw new Error(`FCM delivery failed for all tokens (failures=${result.failureCount}).`);
  }

  async listInbox(
    userId: string,
    options: { limit?: number; cursor?: string } = {},
  ): Promise<NotificationInboxPage> {
    const ownerId = requireUserObjectId(userId);
    const limit = options.limit ?? 30;
    const filter: Record<string, unknown> = { userId: ownerId };

    if (options.cursor) {
      const cursor = decodeInboxCursor(options.cursor);
      filter.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    const [rows, unreadCount] = await Promise.all([
      NotificationReceiptModel.find(filter)
        .select(INBOX_SELECT)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .lean<ReceiptLean[]>()
        .exec(),
      NotificationReceiptModel.countDocuments({
        userId: ownerId,
        readAt: null,
      }).exec(),
    ]);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];

    return {
      items: page.map(toInboxItem),
      unreadCount,
      nextCursor: hasMore && last ? encodeInboxCursor(last.createdAt, last._id) : null,
    };
  }

  async markRead(userId: string, receiptId: string): Promise<NotificationInboxItem> {
    const ownerId = requireUserObjectId(userId);
    if (!isHexObjectId(receiptId)) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }

    const owned = await NotificationReceiptModel.findOne({
      _id: new Types.ObjectId(receiptId),
      userId: ownerId,
    })
      .select(INBOX_SELECT)
      .lean<ReceiptLean>()
      .exec();

    if (!owned) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }

    if (owned.readAt) {
      return toInboxItem(owned);
    }

    const now = new Date();
    const updated = await NotificationReceiptModel.findOneAndUpdate(
      {
        _id: owned._id,
        userId: ownerId,
        readAt: null,
      },
      { $set: { readAt: now } },
      { returnDocument: 'after', projection: INBOX_SELECT },
    )
      .lean<ReceiptLean>()
      .exec();

    return toInboxItem(updated ?? { ...owned, readAt: now });
  }

  async markAllRead(userId: string): Promise<{ markedCount: number }> {
    const ownerId = requireUserObjectId(userId);
    const result = await NotificationReceiptModel.updateMany(
      { userId: ownerId, readAt: null },
      { $set: { readAt: new Date() } },
    ).exec();

    return { markedCount: result.modifiedCount };
  }
}

export const notificationSettingsDto = () => ({
  fcmEnabled: env.FCM_ENABLED,
  maxAlertsPerUser: env.ALERT_MAX_PER_USER,
});
