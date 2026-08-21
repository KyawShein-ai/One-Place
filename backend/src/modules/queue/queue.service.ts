import type { ClientSession } from 'mongoose';
import { QueueRepository, matchProductDedupeKey } from './queue.repository';
import { logger } from '../../config/logger';

export class QueueService {
  constructor(private readonly queueRepository = new QueueRepository()) {}

  async enqueueProductMatch(
    productId: string,
    options?: { alertId?: string; trigger?: string; session?: ClientSession },
  ) {
    const suffix = options?.trigger ? `:${options.trigger}` : '';
    const job = await this.queueRepository.enqueue({
      type: 'MATCH_PRODUCT',
      dedupeKey: `${matchProductDedupeKey(productId)}${suffix}`,
      payload: {
        productId,
        ...(options?.alertId && { alertId: options.alertId }),
        ...(options?.trigger && { trigger: options.trigger }),
      },
      session: options?.session,
    });
    logger.info('[W3][QUEUE][ENQUEUE]', {
      jobId: job?._id ? String(job._id) : undefined,
      productId,
      alertId: options?.alertId,
      type: job?.type,
      status: job?.status,
      dedupeKey: job?.dedupeKey,
    });
    return job;
  }

  async enqueueAlertMatch(
    alertId: string,
    version: number,
    session?: ClientSession,
  ) {
    const job = await this.queueRepository.enqueue({
      type: 'MATCH_ALERT',
      dedupeKey: `match:alert:${alertId}:${version}`,
      payload: { alertId, version },
      session,
    });
    logger.info('[W3][QUEUE][ENQUEUE]', {
      jobId: job?._id ? String(job._id) : undefined,
      alertId,
      type: job?.type,
      status: job?.status,
      dedupeKey: job?.dedupeKey,
    });
    return job;
  }

  async enqueueWatchProduct(productId: string) {
    const job = await this.queueRepository.enqueueOrRequeue({
      type: 'WATCH_PRODUCT',
      dedupeKey: `watch:product:${productId}`,
      payload: { productId },
    });
    logger.info('[WATCH][QUEUE][ENQUEUE]', {
      jobId: job?._id ? String(job._id) : undefined,
      productId,
      type: job?.type,
      status: job?.status,
      dedupeKey: job?.dedupeKey,
    });
    return job;
  }

  get repository(): QueueRepository {
    return this.queueRepository;
  }
}

export const queueService = new QueueService();
