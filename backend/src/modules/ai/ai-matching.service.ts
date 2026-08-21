import { createHash } from 'crypto';
import { env, hasConfiguredMatchingProvider } from '../../config/env';
import { logger } from '../../config/logger';
import { AiMatchCacheModel } from './ai-cache.model';
import type { SemanticMatchInput, SemanticMatchResult } from './ai-matching.types';
import { AiProviderRouter } from './providers/ai-provider-router';

export type { SemanticMatchInput, SemanticMatchResult } from './ai-matching.types';

function buildCacheKey(input: SemanticMatchInput): string {
  const descriptionFingerprint = createHash('sha256')
    .update(input.productDescription.trim().toLowerCase().slice(0, 800))
    .digest('hex')
    .slice(0, 16);

  return createHash('sha256')
    .update(
      [
        'semantic-match-v3',
        env.AI_MATCH_THRESHOLD,
        input.productTitle.trim().toLowerCase(),
        descriptionFingerprint,
        input.productCategory.trim().toLowerCase(),
        input.alertQuery.trim().toLowerCase(),
        (input.alertCategory ?? '').trim().toLowerCase(),
        Math.round(input.productPrice),
      ].join('|'),
    )
    .digest('hex');
}

function heuristicMatch(input: SemanticMatchInput): SemanticMatchResult {
  const haystack = `${input.productTitle} ${input.productDescription} ${input.productCategory}`.toLowerCase();
  const needles = input.alertQuery
    .toLowerCase()
    .split(/[\s,;/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (needles.length === 0) {
    return { matched: false, score: 0, reason: 'Empty alert query.', cached: false };
  }

  const hits = needles.filter((n) => haystack.includes(n)).length;
  const score = hits / needles.length;
  const categoryBoost =
    input.alertCategory && input.alertCategory === input.productCategory ? 0.15 : 0;
  const finalScore = Math.min(1, score + categoryBoost);
  return {
    matched: finalScore >= env.AI_MATCH_THRESHOLD,
    score: Number(finalScore.toFixed(3)),
    reason: `Keyword overlap ${hits}/${needles.length}`,
    cached: false,
  };
}

export class AiMatchingService {
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly useProviderInTest = false,
    private readonly router = AiProviderRouter.createDefault(fetchImpl),
  ) {}

  async match(input: SemanticMatchInput): Promise<SemanticMatchResult> {
    const cacheKey = buildCacheKey(input);
    const cached = await AiMatchCacheModel.findOne({
      cacheKey,
      expiresAt: { $gt: new Date() },
    })
      .lean()
      .exec();

    if (cached) {
      logger.info('[W3][AI][CACHE_HIT]', {
        cacheKeyPrefix: cacheKey.slice(0, 12),
        score: cached.score,
        matched: cached.matched,
        model: cached.model,
      });
      return {
        matched: cached.matched,
        score: cached.score,
        reason: cached.reason ?? 'Cached result.',
        cached: true,
        model: cached.model ?? undefined,
      };
    }

    logger.info('[W3][AI][CACHE_MISS]', {
      cacheKeyPrefix: cacheKey.slice(0, 12),
    });

    if (env.NODE_ENV === 'test' && !this.useProviderInTest) {
      logger.info('[W3][AI][START] heuristic', { reason: 'test_env' });
      return this.persistValid(cacheKey, heuristicMatch(input), 'heuristic');
    }

    if (!hasConfiguredMatchingProvider(env)) {
      if (env.NODE_ENV === 'production') {
        throw new Error('No AI matching provider is configured.');
      }
      logger.info('[W3][AI][START] heuristic', { reason: 'no_configured_provider' });
      return this.persistValid(cacheKey, heuristicMatch(input), 'heuristic');
    }

    const result = await this.router.match(input);
    return this.persistValid(
      cacheKey,
      {
        matched: result.matched,
        score: result.score,
        reason: result.reason,
        cached: false,
        providerId: result.providerId,
        model: result.model,
      },
      `${result.providerId}:${result.model}`,
    );
  }

  private async persistValid(
    cacheKey: string,
    result: SemanticMatchResult,
    model: string,
  ): Promise<SemanticMatchResult> {
    const expiresAt = new Date(Date.now() + env.AI_CACHE_TTL_HOURS * 60 * 60 * 1000);
    await AiMatchCacheModel.findOneAndUpdate(
      { cacheKey },
      {
        cacheKey,
        matched: result.matched,
        score: result.score,
        reason: result.reason,
        model,
        expiresAt,
      },
      { upsert: true, returnDocument: 'after' },
    ).exec();
    return result;
  }
}
