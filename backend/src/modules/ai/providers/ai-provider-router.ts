import { env } from '../../../config/env';
import { logger } from '../../../config/logger';
import type { SemanticMatchInput, SemanticMatchResult } from '../ai-matching.types';
import { GeminiProvider } from './gemini.provider';
import { createDefaultProviders } from './openai-compatible.provider';
import {
  isProviderInCooldown,
  markProviderFailure,
  remainingCooldownMs,
  soonestConfiguredCooldownMs,
  UNAVAILABLE_COOLDOWN_SECONDS,
} from './ai-provider-health';
import { AiProviderError, type AiProvider, type AiProviderCallResult, type AiProviderId } from './ai-provider.types';

function accepted(result: SemanticMatchResult): boolean {
  return result.matched && result.score >= env.AI_MATCH_THRESHOLD;
}

function pickParallelWinner(
  results: AiProviderCallResult[],
  priority: AiProviderId[],
): AiProviderCallResult {
  const rank = new Map(priority.map((id, index) => [id, index]));
  const sorted = [...results].sort((a, b) => {
    const aAccepted = accepted(a) ? 1 : 0;
    const bAccepted = accepted(b) ? 1 : 0;
    if (aAccepted !== bAccepted) return bAccepted - aAccepted;
    if (a.score !== b.score) return b.score - a.score;
    return (rank.get(a.providerId) ?? 99) - (rank.get(b.providerId) ?? 99);
  });
  return sorted[0];
}

export class AiProviderRouter {
  constructor(
    private readonly providers: AiProvider[],
    private readonly timeoutMs = env.AI_PROVIDER_TIMEOUT_MS,
  ) {}

  static createDefault(fetchImpl: typeof fetch = fetch): AiProviderRouter {
    return new AiProviderRouter([new GeminiProvider(fetchImpl), ...createDefaultProviders(fetchImpl)]);
  }

  getProviders(): AiProvider[] {
    return this.providers;
  }

  async match(input: SemanticMatchInput): Promise<AiProviderCallResult> {
    const sequential = await this.matchSequential(input);
    if (sequential.result) {
      return sequential.result;
    }

    if (env.AI_PARALLEL_FALLBACK) {
      const raced = await this.matchParallel(input);
      if (raced) return raced;
    }

    if (sequential.lastError) {
      throw this.withRetryAfter(sequential.lastError);
    }
    throw this.withRetryAfter(
      new AiProviderError('PROVIDER_UNAVAILABLE', 'All configured AI matching providers failed.'),
    );
  }

  private async matchSequential(
    input: SemanticMatchInput,
  ): Promise<{ result: AiProviderCallResult | null; lastError?: AiProviderError }> {
    let lastError: AiProviderError | undefined;

    for (const provider of this.providers) {
      if (!provider.isConfigured()) {
        logger.info('[AI] provider skipped: API key not configured', { provider: provider.id });
        continue;
      }
      if (isProviderInCooldown(provider.id)) {
        logger.info('[AI] provider skipped: cooldown', {
          provider: provider.id,
          remainingMs: remainingCooldownMs(provider.id),
        });
        continue;
      }

      logger.info('[AI] Trying provider', { provider: provider.id });
      try {
        const result = await this.callWithTimeout(provider, input);
        logger.info('[AI] provider succeeded', {
          provider: provider.id,
          matched: result.matched,
          score: result.score,
        });
        return { result };
      } catch (error) {
        const mapped = this.mapProviderError(provider.id, error);
        lastError = mapped;
        markProviderFailure(provider.id, mapped.code, mapped.retryAfterSeconds, Date.now(), mapped.status);
        logger.warn('[AI] provider failed', {
          provider: provider.id,
          code: mapped.code,
          message: mapped.message.slice(0, 200),
        });
      }
    }

    if (lastError) {
      logger.error('[AI] sequential failover exhausted', { code: lastError.code });
    }
    return { result: null, lastError };
  }

  private async matchParallel(input: SemanticMatchInput): Promise<AiProviderCallResult | null> {
    const available = this.providers.filter(
      (provider) => provider.isConfigured() && !isProviderInCooldown(provider.id),
    );
    if (available.length === 0) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const settled = await Promise.allSettled(
        available.map((provider) => provider.complete(input, controller.signal)),
      );
      const winners: AiProviderCallResult[] = [];
      for (let i = 0; i < settled.length; i += 1) {
        const outcome = settled[i];
        const provider = available[i];
        if (outcome.status === 'fulfilled') {
          winners.push(outcome.value);
        } else {
          const mapped = this.mapProviderError(provider.id, outcome.reason);
          markProviderFailure(provider.id, mapped.code, mapped.retryAfterSeconds, Date.now(), mapped.status);
        }
      }
      if (winners.length === 0) return null;
      const selected = pickParallelWinner(
        winners,
        this.providers.map((provider) => provider.id),
      );
      controller.abort();
      return selected;
    } finally {
      clearTimeout(timer);
    }
  }

  private async callWithTimeout(
    provider: AiProvider,
    input: SemanticMatchInput,
  ): Promise<AiProviderCallResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await provider.complete(input, controller.signal);
    } catch (error) {
      throw this.mapProviderError(provider.id, error);
    } finally {
      clearTimeout(timer);
    }
  }

  private mapProviderError(providerId: AiProviderId, error: unknown): AiProviderError {
    if (error instanceof AiProviderError) {
      return error;
    }
    if (error && typeof error === 'object' && (error as { name?: string }).name === 'AbortError') {
      return new AiProviderError(
        'TIMEOUT',
        `AI timeout for ${providerId}`,
        undefined,
        UNAVAILABLE_COOLDOWN_SECONDS,
      );
    }
    return new AiProviderError(
      'PROVIDER_ERROR',
      error instanceof Error ? error.message : String(error),
      undefined,
      UNAVAILABLE_COOLDOWN_SECONDS,
    );
  }

  private withRetryAfter(error: AiProviderError): AiProviderError {
    const configuredIds = this.providers.filter((provider) => provider.isConfigured()).map((provider) => provider.id);
    const soonestMs = soonestConfiguredCooldownMs(configuredIds);
    const soonestSeconds = soonestMs > 0 ? Math.max(1, Math.ceil(soonestMs / 1000)) : undefined;
    const retryAfterSeconds = soonestSeconds ?? error.retryAfterSeconds;
    if (retryAfterSeconds === error.retryAfterSeconds) {
      return error;
    }
    logger.warn('[AI-MATCH] reschedule after provider cooldown', {
      code: error.code,
      retryAfterSeconds,
    });
    return new AiProviderError(error.code, error.message, error.status, retryAfterSeconds);
  }
}
