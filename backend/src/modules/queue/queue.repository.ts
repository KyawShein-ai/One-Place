import { Types, type ClientSession } from 'mongoose';
import { QueueJobModel, type JobType } from './job.model';
import { env } from '../../config/env';

export class QueueRepository {
  async enqueue(input: {
    type: JobType;
    payload: Record<string, unknown>;
    dedupeKey: string;
    maxAttempts?: number;
    session?: ClientSession;
  }) {
    try {
      return await new QueueJobModel({
        type: input.type,
        payload: input.payload,
        dedupeKey: input.dedupeKey,
        status: 'pending',
        attempts: 0,
        maxAttempts: input.maxAttempts ?? env.QUEUE_MAX_ATTEMPTS,
        nextAttemptAt: new Date(),
      }).save({ session: input.session });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        return QueueJobModel.findOne({ dedupeKey: input.dedupeKey })
          .session(input.session ?? null)
          .exec();
      }
      throw error;
    }
  }

  /**
   * Enqueue a job, or reset a completed/dead job with the same dedupeKey back to pending.
   * Used so failed SEND_PUSH deliveries can be retried after MATCH_PRODUCT recovery.
   */
  async enqueueOrRequeue(input: {
    type: JobType;
    payload: Record<string, unknown>;
    dedupeKey: string;
    maxAttempts?: number;
    session?: ClientSession;
  }) {
    const existing = await QueueJobModel.findOne({ dedupeKey: input.dedupeKey })
      .session(input.session ?? null)
      .exec();
    if (!existing) {
      return this.enqueue(input);
    }

    if (existing.status === 'pending' || existing.status === 'processing') {
      return existing;
    }

    existing.type = input.type;
    existing.payload = input.payload;
    existing.status = 'pending';
    existing.attempts = 0;
    existing.maxAttempts = input.maxAttempts ?? env.QUEUE_MAX_ATTEMPTS;
    existing.nextAttemptAt = new Date();
    existing.set('lastError', undefined);
    existing.set('completedAt', undefined);
    existing.set('lockedAt', undefined);
    existing.set('lockedBy', undefined);
    await existing.save({ session: input.session });
    return existing;
  }

  async claimBatch(workerId: string, limit: number) {
    const now = new Date();
    const claimed = [];

    for (let i = 0; i < limit; i += 1) {
      const job = await QueueJobModel.findOneAndUpdate(
        {
          status: 'pending',
          nextAttemptAt: { $lte: now },
          $expr: { $lt: ['$attempts', '$maxAttempts'] },
        },
        {
          $set: {
            status: 'processing',
            lockedAt: now,
            lockedBy: workerId,
          },
          $inc: { attempts: 1 },
        },
        { sort: { nextAttemptAt: 1, createdAt: 1 }, returnDocument: 'after' },
      ).exec();

      if (!job) break;
      claimed.push(job);
    }

    return claimed;
  }

  async touchLock(jobId: string, workerId: string): Promise<boolean> {
    const result = await QueueJobModel.updateOne(
      { _id: jobId, status: 'processing', lockedBy: workerId },
      { $set: { lockedAt: new Date() } },
    ).exec();
    return result.modifiedCount === 1;
  }

  async markCompleted(jobId: string, workerId: string): Promise<boolean> {
    const result = await QueueJobModel.updateOne(
      { _id: jobId, status: 'processing', lockedBy: workerId },
      {
        $set: {
          status: 'completed',
          completedAt: new Date(),
          lastError: undefined,
          lockedAt: undefined,
          lockedBy: undefined,
        },
      },
    ).exec();
    return result.modifiedCount === 1;
  }

  async markFailed(
    jobId: string,
    workerId: string,
    errorMessage: string,
    maxAttempts: number,
    attempts: number,
    retryAfterSeconds?: number,
  ): Promise<boolean> {
    const isDead = attempts >= maxAttempts;
    const exponentialMs = Math.min(60_000, 1000 * 2 ** Math.min(attempts, 6));
    const providerWaitMs =
      retryAfterSeconds && retryAfterSeconds > 0 ? Math.min(15 * 60 * 1000, retryAfterSeconds * 1000) : 0;
    const backoffMs = Math.max(exponentialMs, providerWaitMs);
    const result = await QueueJobModel.updateOne(
      { _id: jobId, status: 'processing', lockedBy: workerId },
      {
        $set: {
          status: isDead ? 'dead' : 'pending',
          lastError: errorMessage.slice(0, 2000),
          nextAttemptAt: new Date(Date.now() + backoffMs),
          lockedAt: undefined,
          lockedBy: undefined,
        },
      },
    ).exec();
    return result.modifiedCount === 1;
  }

  async recoverStaleLocks(staleMs = env.QUEUE_LOCK_TIMEOUT_MS): Promise<number> {
    const cutoff = new Date(Date.now() - staleMs);
    const dead = await QueueJobModel.updateMany(
      {
        status: 'processing',
        lockedAt: { $lte: cutoff },
        $expr: { $gte: ['$attempts', '$maxAttempts'] },
      },
      {
        $set: {
          status: 'dead',
          lockedAt: undefined,
          lockedBy: undefined,
          lastError: 'Stale lock expired after maximum attempts.',
        },
      },
    ).exec();
    const pending = await QueueJobModel.updateMany(
      {
        status: 'processing',
        lockedAt: { $lte: cutoff },
        $expr: { $lt: ['$attempts', '$maxAttempts'] },
      },
      {
        $set: {
          status: 'pending',
          nextAttemptAt: new Date(),
          lockedAt: undefined,
          lockedBy: undefined,
          lastError: 'Recovered stale lock.',
        },
      },
    ).exec();
    return dead.modifiedCount + pending.modifiedCount;
  }
}

export function matchProductDedupeKey(productId: string): string {
  return `match:product:${productId}`;
}

export function pushDedupeKey(alertId: string, productId: string): string {
  return `push:alert:${alertId}:product:${productId}`;
}

export function isObjectId(value: string): boolean {
  return Types.ObjectId.isValid(value);
}
