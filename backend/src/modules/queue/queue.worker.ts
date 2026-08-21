import { randomUUID } from 'crypto';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { MatchingEngine } from '../matching/matching.engine';
import { AlertReplayService } from '../matching/alert-replay.service';
import { NotificationService } from '../notifications/notification.service';
import { initFirebaseAdmin } from '../notifications/fcm.service';
import { WatchEvaluationService } from '../watches/watch-evaluation.service';
import { QueueRepository } from './queue.repository';

export class QueueWorker {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly workerId = `worker-${randomUUID().slice(0, 8)}`;

  constructor(
    private readonly queueRepository = new QueueRepository(),
    private readonly matchingEngine = new MatchingEngine(),
    private readonly alertReplayService = new AlertReplayService(),
    private readonly notificationService = new NotificationService(),
    private readonly watchEvaluation = new WatchEvaluationService(),
  ) {}

  start(): void {
    if (this.timer || env.NODE_ENV === 'test') return;
    initFirebaseAdmin();
    this.timer = setInterval(() => {
      void this.tick();
    }, env.QUEUE_POLL_INTERVAL_MS);
    this.timer.unref();
    logger.info('Queue worker started.', { workerId: this.workerId });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const recovered = await this.queueRepository.recoverStaleLocks();
      if (recovered > 0) {
        logger.warn('[W3][QUEUE][RECOVERED]', { workerId: this.workerId, count: recovered });
      }
      const jobs = await this.queueRepository.claimBatch(this.workerId, env.QUEUE_BATCH_SIZE);
      for (const job of jobs) {
        const jobId = String(job._id);
        logger.info('[W3][QUEUE][CLAIMED]', {
          jobId,
          type: job.type,
          attempts: job.attempts,
          maxAttempts: job.maxAttempts,
          workerId: this.workerId,
        });
        const heartbeat = setInterval(() => {
          void this.queueRepository
            .touchLock(jobId, this.workerId)
            .then((owned) => {
              if (!owned) {
                logger.warn('[W3][QUEUE][LEASE_LOST]', { jobId, workerId: this.workerId });
              }
            })
            .catch((error) => {
              logger.error('[W3][QUEUE][HEARTBEAT_ERROR]', {
                jobId,
                workerId: this.workerId,
                message: error instanceof Error ? error.message : String(error),
              });
            });
        }, env.QUEUE_HEARTBEAT_MS);
        heartbeat.unref();
        try {
          await this.processJob(job.type, job.payload as Record<string, unknown>);
          clearInterval(heartbeat);
          const completed = await this.queueRepository.markCompleted(jobId, this.workerId);
          if (!completed) {
            logger.warn('[W3][QUEUE][COMPLETION_SKIPPED_LEASE_LOST]', {
              jobId,
              type: job.type,
              workerId: this.workerId,
            });
            continue;
          }
          logger.info('[W3][QUEUE][COMPLETED]', {
            jobId,
            type: job.type,
            workerId: this.workerId,
          });
        } catch (error) {
          clearInterval(heartbeat);
          const message = error instanceof Error ? error.message : String(error);
          logger.error('Queue job failed.', {
            jobId,
            type: job.type,
            message,
          });
          const marked = await this.queueRepository.markFailed(
            jobId,
            this.workerId,
            message,
            job.maxAttempts,
            job.attempts,
            retryAfterSecondsFromError(error),
          );
          if (!marked) {
            logger.warn('[W3][QUEUE][FAILURE_SKIPPED_LEASE_LOST]', {
              jobId,
              type: job.type,
              workerId: this.workerId,
            });
            continue;
          }
          logger.warn('[W3][QUEUE][RETRY_OR_DEAD]', {
            jobId,
            type: job.type,
            attempts: job.attempts,
            maxAttempts: job.maxAttempts,
          });
        }
      }
    } catch (error) {
      logger.error('Queue worker tick failed.', {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.running = false;
    }
  }

  private async processJob(type: string, payload: Record<string, unknown>): Promise<void> {
    const objectId = /^[a-f\d]{24}$/i;
    if (type === 'MATCH_PRODUCT') {
      const productId = String(payload.productId ?? '');
      if (!objectId.test(productId)) {
        throw new Error('Invalid MATCH_PRODUCT payload: productId.');
      }
      const alertId = payload.alertId ? String(payload.alertId) : undefined;
      if (alertId && !objectId.test(alertId)) {
        throw new Error('Invalid MATCH_PRODUCT payload: alertId.');
      }
      await this.matchingEngine.matchProduct(productId, alertId);
      return;
    }

    if (type === 'MATCH_ALERT') {
      const alertId = String(payload.alertId ?? '');
      if (!objectId.test(alertId)) {
        throw new Error('Invalid MATCH_ALERT payload: alertId.');
      }
      await this.alertReplayService.matchExistingProducts(alertId);
      return;
    }

    if (type === 'WATCH_PRODUCT') {
      const productId = String(payload.productId ?? '');
      if (!objectId.test(productId)) {
        throw new Error('Invalid WATCH_PRODUCT payload: productId.');
      }
      await this.watchEvaluation.evaluateProduct(productId);
      return;
    }

    if (type === 'SEND_PUSH') {
      const source = payload.source === 'watch' ? 'watch' : 'alert';
      const userId = String(payload.userId ?? '');
      const productId = String(payload.productId ?? '');
      const title = String(payload.title ?? '');
      const body = String(payload.body ?? '');
      const dedupeKey = String(payload.dedupeKey ?? '');
      if (!title || !body || !dedupeKey) {
        throw new Error('Invalid SEND_PUSH payload: title/body/dedupeKey.');
      }
      if (source === 'watch') {
        const watchId = String(payload.watchId ?? '');
        if (!objectId.test(userId) || !objectId.test(watchId) || !objectId.test(productId)) {
          throw new Error('Invalid SEND_PUSH payload: watch ids.');
        }
        await this.notificationService.sendAlertPush({
          userId,
          watchId,
          productId,
          title,
          body,
          dedupeKey,
          source: 'watch',
          eventType: payload.eventType ? String(payload.eventType) : undefined,
          alertId: payload.alertId ? String(payload.alertId) : undefined,
        });
        return;
      }
      const alertId = String(payload.alertId ?? '');
      if (!objectId.test(userId) || !objectId.test(alertId) || !objectId.test(productId)) {
        throw new Error('Invalid SEND_PUSH payload: ids.');
      }
      await this.notificationService.sendAlertPush({
        userId,
        alertId,
        productId,
        title,
        body,
        dedupeKey,
        score: payload.score !== undefined ? Number(payload.score) : undefined,
      });
      return;
    }

    throw new Error(`Unknown job type: ${type}`);
  }
}

export const queueWorker = new QueueWorker();

function retryAfterSecondsFromError(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const value = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}
