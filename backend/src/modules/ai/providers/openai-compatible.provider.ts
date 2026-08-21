import { env } from '../../../config/env';
import type { SemanticMatchInput } from '../ai-matching.types';
import { callOpenAiCompatible } from './ai-openai-compatible';
import type { AiProvider, AiProviderCallResult, AiProviderId } from './ai-provider.types';

type OpenAiProviderConfig = {
  id: AiProviderId;
  isConfigured: () => boolean;
  apiKey: () => string | undefined;
  baseUrl: () => string;
  model: () => string;
};

export class OpenAiCompatibleProvider implements AiProvider {
  constructor(
    private readonly config: OpenAiProviderConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get id(): AiProviderId {
    return this.config.id;
  }

  isConfigured(): boolean {
    return this.config.isConfigured();
  }

  async complete(input: SemanticMatchInput, signal: AbortSignal): Promise<AiProviderCallResult> {
    const apiKey = this.config.apiKey();
    if (!apiKey) {
      throw new Error(`${this.id} is not configured.`);
    }
    const parsed = await callOpenAiCompatible({
      providerId: this.id,
      apiKey,
      baseUrl: this.config.baseUrl(),
      model: this.config.model(),
      input,
      fetchImpl: this.fetchImpl,
      signal,
    });
    return {
      ...parsed,
      cached: false,
      providerId: this.id,
      model: this.config.model(),
    };
  }
}

export function createDefaultProviders(fetchImpl: typeof fetch = fetch): AiProvider[] {
  return [
    new OpenAiCompatibleProvider(
      {
        id: 'deepseek_pro',
        isConfigured: () => Boolean(env.DEEPSEEK_PRO_API_KEY),
        apiKey: () => env.DEEPSEEK_PRO_API_KEY,
        baseUrl: () => env.DEEPSEEK_PRO_BASE_URL,
        model: () => env.DEEPSEEK_PRO_MODEL,
      },
      fetchImpl,
    ),
    new OpenAiCompatibleProvider(
      {
        id: 'deepseek_flash',
        isConfigured: () => Boolean(env.DEEPSEEK_FLASH_API_KEY),
        apiKey: () => env.DEEPSEEK_FLASH_API_KEY,
        baseUrl: () => env.DEEPSEEK_FLASH_BASE_URL,
        model: () => env.DEEPSEEK_FLASH_MODEL,
      },
      fetchImpl,
    ),
    new OpenAiCompatibleProvider(
      {
        id: 'dots',
        isConfigured: () => Boolean(env.DOTS_API_KEY),
        apiKey: () => env.DOTS_API_KEY,
        baseUrl: () => env.DOTS_BASE_URL,
        model: () => env.DOTS_MODEL,
      },
      fetchImpl,
    ),
    new OpenAiCompatibleProvider(
      {
        id: 'kimi',
        isConfigured: () => Boolean(env.AI_KIMI_ENABLED && env.AI_API_KEY),
        apiKey: () => env.AI_API_KEY,
        baseUrl: () => env.AI_BASE_URL,
        model: () => env.AI_MODEL,
      },
      fetchImpl,
    ),
  ];
}
