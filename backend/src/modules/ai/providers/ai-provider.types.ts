import type { SemanticMatchInput, SemanticMatchResult } from '../ai-matching.types';

export const AI_PROVIDER_IDS = [
  'gemini',
  'deepseek_pro',
  'deepseek_flash',
  'dots',
  'kimi',
] as const;

export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

export type AiFailureCode =
  | 'TIMEOUT'
  | 'RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_ERROR'
  | 'INVALID_RESPONSE';

export class AiProviderError extends Error {
  constructor(
    public readonly code: AiFailureCode,
    message: string,
    public readonly status?: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export type AiProviderCallResult = SemanticMatchResult & {
  providerId: AiProviderId;
  model: string;
};

export interface AiProvider {
  readonly id: AiProviderId;
  isConfigured(): boolean;
  complete(input: SemanticMatchInput, signal: AbortSignal): Promise<AiProviderCallResult>;
}

export const SEMANTIC_SYSTEM_PROMPT =
  'You match marketplace listings to buyer alert queries. Reply ONLY with JSON: {"matched":boolean,"score":number,"reason":string}. score is 0..1. Be strict: matched=true only when the product clearly fits the buyer intent.';
