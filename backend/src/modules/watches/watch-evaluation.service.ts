import { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { isHexObjectId } from '../../common/utils/object-id';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { NotificationReceiptModel } from '../notifications/notification-receipt.model';
import { isPurchasable } from '../products/product-inventory';
import { ProductModel } from '../products/product.model';
import { QueueRepository } from '../queue/queue.repository';
import { ListingWatchModel } from './listing-watch.model';
import { getWatchEffectivePrice } from './watch-effective-price';

export type WatchEventType = 'PRICE_DROP' | 'RESTOCK';

function formatPrice(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} MMK`;
}

function watchPriceDedupeKey(watchId: string, effectivePrice: number): string {
  return `push:watch:${watchId}:price:${Math.round(effectivePrice)}`;
}

function watchRestockDedupeKey(watchId: string, generation: number): string {
  return `push:watch:${watchId}:restock:${generation}`;
}

export class WatchEvaluationService {
  constructor(private readonly queueRepository = new QueueRepository()) {}

  async evaluateProduct(productId: string): Promise<{ watchers: number; notified: number }> {
    if (!isHexObjectId(productId)) {
      throw new Error('Invalid WATCH_PRODUCT payload: productId.');
    }

    const product = await ProductModel.findById(productId).lean().exec();
    if (!product || product.status === 'deleted') {
      logger.info('Listing watch eval skipped missing/deleted product.', { productId });
      return { watchers: 0, notified: 0 };
    }

    const sellerId = resolveRefId(product.sellerId, 'INVALID_REFERENCE');
    const currentPrice = await getWatchEffectivePrice(product);
    const currentPurchasable = isPurchasable(product);
    const batchSize = env.MATCH_CANDIDATE_LIMIT;

    let watchers = 0;
    let notified = 0;
    let afterId: Types.ObjectId | undefined;

    for (;;) {
      const filter: Record<string, unknown> = { productId: product._id };
      if (afterId) {
        filter._id = { $gt: afterId };
      }
      const batch = await ListingWatchModel.find(filter)
        .sort({ _id: 1 })
        .limit(batchSize)
        .lean()
        .exec();
      if (!batch.length) break;

      for (const watch of batch) {
        watchers += 1;
        const created = await this.evaluateWatch({
          watch,
          sellerId,
          productId,
          productTitle: product.title,
          currentPrice,
          currentPurchasable,
        });
        notified += created;
      }

      afterId = batch[batch.length - 1]._id as Types.ObjectId;
      if (batch.length < batchSize) break;
    }

    logger.info('Listing watch evaluation completed.', {
      productId,
      watchers,
      notified,
      currentPrice,
      currentPurchasable,
    });
    return { watchers, notified };
  }

  private async evaluateWatch(input: {
    watch: {
      _id: Types.ObjectId;
      userId: Types.ObjectId;
      productId: Types.ObjectId;
      lastEffectivePrice: number;
      lastPurchasable: boolean;
      restockGeneration?: number;
    };
    sellerId: string;
    productId: string;
    productTitle: string;
    currentPrice: number;
    currentPurchasable: boolean;
  }): Promise<number> {
    const watchId = String(input.watch._id);
    const userId = String(input.watch.userId);
    const lastPrice = Number(input.watch.lastEffectivePrice);
    const lastPurchasable = Boolean(input.watch.lastPurchasable);
    const restockGeneration = Number(input.watch.restockGeneration ?? 0);
    const isSeller = userId === input.sellerId;
    const priceDropped =
      Number.isFinite(lastPrice) && Number.isFinite(input.currentPrice) && input.currentPrice < lastPrice;
    const restocked = lastPurchasable === false && input.currentPurchasable === true;

    let created = 0;
    if (!isSeller) {
      if (priceDropped) {
        const didCreate = await this.persistWatchNotification({
          userId,
          watchId,
          productId: input.productId,
          eventType: 'PRICE_DROP',
          title: `Price dropped on ${input.productTitle}`.slice(0, 200),
          body: `Now ${formatPrice(input.currentPrice)} (was ${formatPrice(lastPrice)})`.slice(0, 500),
          dedupeKey: watchPriceDedupeKey(watchId, input.currentPrice),
        });
        if (didCreate) created += 1;
      }
      if (restocked) {
        const didCreate = await this.persistWatchNotification({
          userId,
          watchId,
          productId: input.productId,
          eventType: 'RESTOCK',
          title: `${input.productTitle} is back in stock`.slice(0, 200),
          body: 'A listing you watch is available again.'.slice(0, 500),
          dedupeKey: watchRestockDedupeKey(watchId, restockGeneration),
        });
        if (didCreate) created += 1;
      }
    }

    const updateFilter: Record<string, unknown> = { _id: input.watch._id };
    const update: Record<string, unknown> = {
      $set: {
        lastEffectivePrice: input.currentPrice,
        lastPurchasable: input.currentPurchasable,
      },
    };
    if (restocked) {
      updateFilter.restockGeneration = restockGeneration;
      update.$inc = { restockGeneration: 1 };
    }
    await ListingWatchModel.updateOne(updateFilter, update).exec();
    return created;
  }

  private async persistWatchNotification(input: {
    userId: string;
    watchId: string;
    productId: string;
    eventType: WatchEventType;
    title: string;
    body: string;
    dedupeKey: string;
  }): Promise<boolean> {
    let createdReceipt = false;
    try {
      await NotificationReceiptModel.create({
        userId: new Types.ObjectId(input.userId),
        productId: new Types.ObjectId(input.productId),
        watchId: new Types.ObjectId(input.watchId),
        source: 'watch',
        dedupeKey: input.dedupeKey,
        title: input.title,
        body: input.body,
        status: 'queued',
      });
      createdReceipt = true;
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code !== 11000) {
        throw error;
      }
    }

    await this.queueRepository.enqueueOrRequeue({
      type: 'SEND_PUSH',
      dedupeKey: `job:${input.dedupeKey}`,
      maxAttempts: Math.max(env.QUEUE_MAX_ATTEMPTS, 10),
      payload: {
        userId: input.userId,
        watchId: input.watchId,
        productId: input.productId,
        source: 'watch',
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        dedupeKey: input.dedupeKey,
      },
    });

    return createdReceipt;
  }
}
