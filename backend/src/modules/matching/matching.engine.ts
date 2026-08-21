import mongoose, { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AiMatchingService } from '../ai/ai-matching.service';
import { AlertRepository } from '../alerts/alert.repository';
import { ProductModel } from '../products/product.model';
import { NotificationReceiptModel } from '../notifications/notification-receipt.model';
import { QueueRepository, pushDedupeKey } from '../queue/queue.repository';

export class MatchingEngine {
  constructor(
    private readonly alertRepository = new AlertRepository(),
    private readonly aiMatching = new AiMatchingService(),
    private readonly queueRepository = new QueueRepository(),
  ) {}

  async matchProduct(
    productId: string,
    targetAlertId?: string,
  ): Promise<{ candidates: number; matched: number; queued: number }> {
    if (!Types.ObjectId.isValid(productId)) {
      throw new Error('Invalid product id.');
    }
    if (targetAlertId && !Types.ObjectId.isValid(targetAlertId)) {
      throw new Error('Invalid target alert id.');
    }

    const product = await ProductModel.findById(productId).lean().exec();
    if (!product || product.status !== 'active') {
      logger.info('[W3][MATCH] skip inactive/missing product', { productId, status: product?.status });
      return { candidates: 0, matched: 0, queued: 0 };
    }

    const candidates = await this.alertRepository.findCandidatesForProduct(
      {
        _id: product._id,
        sellerId: product.sellerId,
        category: product.category,
        price: product.price,
        location: product.location
          ? { coordinates: product.location.coordinates as [number, number] }
          : null,
      },
      env.MATCH_CANDIDATE_LIMIT,
      targetAlertId,
    );

    logger.info('[W3][AI] candidatesSentToAI', {
      productId,
      targetAlertId,
      candidatesSentToAI: candidates.length,
      model: env.AI_MODEL,
    });

    let matched = 0;
    let queued = 0;

    const batchSize = 5;
    const providerErrors: Error[] = [];
    for (let i = 0; i < candidates.length; i += batchSize) {
      const slice = candidates.slice(i, i + batchSize);
      const results = await Promise.all(
        slice.map(async (alert) => {
          try {
            const ai = await this.aiMatching.match({
              productTitle: product.title,
              productDescription: product.description,
              productCategory: product.category,
              productPrice: product.price,
              alertQuery: alert.query,
              alertCategory: alert.category || undefined,
            });
            logger.info('[W3][AI][MATCH]', {
              productId,
              alertId: String(alert._id),
              matched: ai.matched,
              score: ai.score,
              threshold: env.AI_MATCH_THRESHOLD,
              accepted: ai.matched && ai.score >= env.AI_MATCH_THRESHOLD,
              cached: ai.cached,
              reason: ai.reason.slice(0, 120),
            });
            return { alert, ai };
          } catch (error) {
            const err = error instanceof Error ? error : new Error(String(error));
            providerErrors.push(err);
            logger.error('[W3][AI][MATCH_ALERT_FAILED]', {
              productId,
              alertId: String(alert._id),
              message: err.message,
            });
            return { alert, ai: null as null };
          }
        }),
      );

      for (const { alert, ai } of results) {
        if (!ai || !ai.matched || ai.score < env.AI_MATCH_THRESHOLD) continue;
        matched += 1;

        const dedupeKey = pushDedupeKey(String(alert._id), productId);
        const persisted = await this.persistAcceptedMatch({
          userId: String(alert.userId),
          alertId: String(alert._id),
          productId,
          dedupeKey,
          title: 'New match for your alert',
          body: `${product.title} — ${Math.round(product.price)} MMK`,
          score: ai.score,
        });
        if (persisted.createdReceipt) {
          logger.info('[W3][RECEIPT][CREATED]', {
            productId,
            alertId: String(alert._id),
            userId: String(alert.userId),
            dedupeKey,
            status: 'queued',
            score: ai.score,
          });
        }
        if (persisted.queued) queued += 1;
      }
    }

    // Persist successful alert matches, then rethrow so the queue can retry
    // remaining AI failures. Receipt/push paths remain idempotent.
    if (providerErrors.length > 0) {
      throw providerErrors[0];
    }

    logger.info('[W3][MATCH] completed', {
      productId,
      targetAlertId,
      candidates: candidates.length,
      matched,
      queued,
    });

    return { candidates: candidates.length, matched, queued };
  }

  private async persistAcceptedMatch(input: {
    userId: string;
    alertId: string;
    productId: string;
    dedupeKey: string;
    title: string;
    body: string;
    score: number;
  }): Promise<{ createdReceipt: boolean; queued: boolean }> {
    let result = { createdReceipt: false, queued: false };
    await mongoose.connection.transaction(async (session) => {
      const existing = await NotificationReceiptModel.findOne({ dedupeKey: input.dedupeKey })
        .session(session)
        .exec();
      if (existing?.status === 'sent') return;

      if (!existing) {
        await new NotificationReceiptModel({
          userId: new Types.ObjectId(input.userId),
          alertId: new Types.ObjectId(input.alertId),
          productId: new Types.ObjectId(input.productId),
          dedupeKey: input.dedupeKey,
          title: input.title,
          body: input.body,
          score: input.score,
          status: 'queued',
        }).save({ session });
        result.createdReceipt = true;
      } else {
        existing.status = 'queued';
        existing.score = input.score;
        existing.title = input.title;
        existing.body = input.body;
        await existing.save({ session });
      }

      await this.queueRepository.enqueueOrRequeue({
        type: 'SEND_PUSH',
        dedupeKey: `job:${input.dedupeKey}`,
        maxAttempts: Math.max(env.QUEUE_MAX_ATTEMPTS, 10),
        payload: {
          userId: input.userId,
          alertId: input.alertId,
          productId: input.productId,
          title: input.title,
          body: input.body,
          score: input.score,
          dedupeKey: input.dedupeKey,
        },
        session,
      });

      if (result.createdReceipt) {
        await this.alertRepository.bumpMatch(input.alertId, session);
      }
      result.queued = true;
    });
    return result;
  }
}
