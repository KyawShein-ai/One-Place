import { env } from '../../../config/env';
import { AiProviderError } from './ai-provider.types';

export type ParsedSemanticPayload = {
  matched: boolean;
  score: number;
  reason: string;
};

export function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

export function parseSemanticPayload(raw: string): ParsedSemanticPayload {
  let parsed: { matched?: unknown; score?: unknown; reason?: unknown };
  try {
    parsed = JSON.parse(extractJsonObject(raw)) as {
      matched?: unknown;
      score?: unknown;
      reason?: unknown;
    };
  } catch {
    throw new AiProviderError('INVALID_RESPONSE', 'AI response parsing failed: content is not valid JSON.');
  }

  if (typeof parsed.matched !== 'boolean') {
    throw new AiProviderError('INVALID_RESPONSE', 'AI response parsing failed: matched must be a boolean.');
  }
  if (
    typeof parsed.score !== 'number' ||
    !Number.isFinite(parsed.score) ||
    parsed.score < 0 ||
    parsed.score > 1
  ) {
    throw new AiProviderError(
      'INVALID_RESPONSE',
      'AI response parsing failed: score must be a number from 0 to 1.',
    );
  }
  if (typeof parsed.reason !== 'string' || !parsed.reason.trim()) {
    throw new AiProviderError(
      'INVALID_RESPONSE',
      'AI response parsing failed: reason must be a non-empty string.',
    );
  }

  const score = parsed.score;
  return {
    matched: parsed.matched && score >= env.AI_MATCH_THRESHOLD,
    score: Number(score.toFixed(3)),
    reason: parsed.reason.slice(0, 500),
  };
}

export function userMatchPayload(input: {
  productTitle: string;
  productDescription: string;
  productCategory: string;
  productPrice: number;
  alertQuery: string;
  alertCategory?: string;
}): string {
  return JSON.stringify({
    product: {
      title: input.productTitle.slice(0, 200),
      description: input.productDescription.slice(0, 600),
      category: input.productCategory,
      price: input.productPrice,
    },
    alert: {
      query: input.alertQuery.slice(0, 300),
      category: input.alertCategory ?? null,
    },
  });
}

export function looksLikeResponseFormatUnsupported(status: number, body: string): boolean {
  if (status < 400 || status >= 500) return false;
  const text = body.toLowerCase();
  return (
    text.includes('response_format') ||
    text.includes('json_object') ||
    text.includes('responseformat')
  );
}
