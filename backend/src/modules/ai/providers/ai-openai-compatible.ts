import { logger } from '../../../config/logger';
import type { SemanticMatchInput } from '../ai-matching.types';
import {
  looksLikeResponseFormatUnsupported,
  parseSemanticPayload,
  userMatchPayload,
} from './ai-semantic-parse';
import { AiProviderError, SEMANTIC_SYSTEM_PROMPT, type AiProviderId } from './ai-provider.types';
import {
  AUTH_COOLDOWN_SECONDS,
  RATE_LIMIT_DEFAULT_SECONDS,
  UNAVAILABLE_COOLDOWN_SECONDS,
  parseRetryAfterSeconds,
} from './ai-provider-health';

export function chatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

function classifyHttpError(status: number, body: string, retryAfter?: number): AiProviderError {
  if (status === 429) {
    return new AiProviderError(
      'RATE_LIMITED',
      `AI HTTP ${status}`,
      status,
      retryAfter && retryAfter > 0 ? retryAfter : RATE_LIMIT_DEFAULT_SECONDS,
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

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  return name === 'AbortError' || name === 'TimeoutError';
}

export async function callOpenAiCompatible(options: {
  providerId: AiProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  input: SemanticMatchInput;
  fetchImpl: typeof fetch;
  signal: AbortSignal;
}): Promise<{ matched: boolean; score: number; reason: string }> {
  const url = chatCompletionsUrl(options.baseUrl);
  const started = Date.now();

  const bodyWithFormat = {
    model: options.model,
    temperature: 0,
    response_format: { type: 'json_object' as const },
    messages: [
      { role: 'system' as const, content: SEMANTIC_SYSTEM_PROMPT },
      { role: 'user' as const, content: userMatchPayload(options.input) },
    ],
  };

  logger.info('[AI][REQUEST]', {
    provider: options.providerId,
    model: options.model,
  });

  const execute = async (includeResponseFormat: boolean): Promise<Response> => {
    const payload = includeResponseFormat
      ? bodyWithFormat
      : {
          model: bodyWithFormat.model,
          temperature: bodyWithFormat.temperature,
          messages: bodyWithFormat.messages,
        };
    return options.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  };

  try {
    let response = await execute(true);
    if (!response.ok) {
      const text = await response.text();
      if (looksLikeResponseFormatUnsupported(response.status, text)) {
        logger.info('[AI] retrying without response_format', { provider: options.providerId });
        response = await execute(false);
        if (!response.ok) {
          const retryText = await response.text();
          throw classifyHttpError(
            response.status,
            retryText,
            parseRetryAfterSeconds(response.headers.get('retry-after')),
          );
        }
      } else {
        throw classifyHttpError(
          response.status,
          text,
          parseRetryAfterSeconds(response.headers.get('retry-after')),
        );
      }
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    const raw =
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.map((part) => part.text ?? '').join('')
          : '{}';
    const parsed = parseSemanticPayload(raw);

    logger.info('[AI][RESPONSE]', {
      provider: options.providerId,
      model: options.model,
      status: response.status,
      latencyMs: Date.now() - started,
      score: parsed.score,
      matched: parsed.matched,
    });

    return parsed;
  } catch (error) {
      if (isAbortError(error)) {
        throw new AiProviderError('TIMEOUT', `AI timeout for ${options.providerId}`, undefined, UNAVAILABLE_COOLDOWN_SECONDS);
      }
    if (error instanceof AiProviderError) {
      throw error;
    }
    throw new AiProviderError(
      'PROVIDER_UNAVAILABLE',
      error instanceof Error ? error.message : String(error),
    );
  }
}
