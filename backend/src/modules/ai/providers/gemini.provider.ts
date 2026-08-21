import { env } from '../../../config/env';
import { logger } from '../../../config/logger';
import type { SemanticMatchInput } from '../ai-matching.types';
import { parseSemanticPayload, userMatchPayload } from './ai-semantic-parse';
import {
  AiProviderError,
  SEMANTIC_SYSTEM_PROMPT,
  type AiProvider,
  type AiProviderCallResult,
} from './ai-provider.types';
import {
  AUTH_COOLDOWN_SECONDS,
  RATE_LIMIT_DEFAULT_SECONDS,
  UNAVAILABLE_COOLDOWN_SECONDS,
  parseRetryAfterSeconds,
} from './ai-provider-health';

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (error as { name?: string }).name === 'AbortError';
}

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini' as const;

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  isConfigured(): boolean {
    return Boolean(env.GEMINI_API_KEY);
  }

  async complete(input: SemanticMatchInput, signal: AbortSignal): Promise<AiProviderCallResult> {
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new AiProviderError('PROVIDER_ERROR', 'Gemini API key is not configured.');
    }

    const base = env.GEMINI_BASE_URL.replace(/\/$/, '');
    const url = `${base}/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`;
    const started = Date.now();

    logger.info('[AI][REQUEST]', { provider: this.id, model: env.GEMINI_MODEL });

    const payload = {
      systemInstruction: { parts: [{ text: SEMANTIC_SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: userMatchPayload(input) }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    };

    try {
      let response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal,
      });

      if (!response.ok) {
        const text = await response.text();
        if (response.status >= 400 && response.status < 500 && text.toLowerCase().includes('responsemimetype')) {
          response = await this.fetchImpl(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              ...payload,
              generationConfig: { temperature: 0 },
            }),
            signal,
          });
        } else {
          throw this.httpError(response.status, text, response.headers.get('retry-after'));
        }
      }

      if (!response.ok) {
        const text = await response.text();
        throw this.httpError(response.status, text, response.headers.get('retry-after'));
      }

      const body = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '{}';
      const parsed = parseSemanticPayload(raw);

      logger.info('[AI][RESPONSE]', {
        provider: this.id,
        model: env.GEMINI_MODEL,
        status: response.status,
        latencyMs: Date.now() - started,
        score: parsed.score,
        matched: parsed.matched,
      });

      return {
        ...parsed,
        cached: false,
        providerId: this.id,
        model: env.GEMINI_MODEL,
      };
    } catch (error) {
      if (isAbortError(error)) {
        throw new AiProviderError('TIMEOUT', 'AI timeout for gemini', undefined, UNAVAILABLE_COOLDOWN_SECONDS);
      }
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(
        'PROVIDER_UNAVAILABLE',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private httpError(status: number, body: string, retryAfter: string | null): AiProviderError {
    if (status === 429) {
      return new AiProviderError(
        'RATE_LIMITED',
        `AI HTTP ${status}`,
        status,
        parseRetryAfterSeconds(retryAfter) ?? RATE_LIMIT_DEFAULT_SECONDS,
      );
    }
    if (status === 401 || status === 403) {
      return new AiProviderError('PROVIDER_ERROR', `AI HTTP ${status}`, status, AUTH_COOLDOWN_SECONDS);
    }
    if (status >= 500) {
      return new AiProviderError(
        'PROVIDER_UNAVAILABLE',
        `AI HTTP ${status}: ${body.slice(0, 200)}`,
        status,
        UNAVAILABLE_COOLDOWN_SECONDS,
      );
    }
    return new AiProviderError('PROVIDER_ERROR', `AI HTTP ${status}: ${body.slice(0, 200)}`, status);
  }
}
