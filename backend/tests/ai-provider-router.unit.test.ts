import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { AiProviderError, type AiProvider, type AiProviderCallResult } from '../src/modules/ai/providers/ai-provider.types';
import { AiProviderRouter } from '../src/modules/ai/providers/ai-provider-router';
import { isProviderInCooldown, resetAiProviderHealth } from '../src/modules/ai/providers/ai-provider-health';
import { callOpenAiCompatible } from '../src/modules/ai/providers/ai-openai-compatible';
import { GeminiProvider } from '../src/modules/ai/providers/gemini.provider';
import { parseSemanticPayload } from '../src/modules/ai/providers/ai-semantic-parse';
import type { SemanticMatchInput } from '../src/modules/ai/ai-matching.types';

const sample: SemanticMatchInput = {
  productTitle: 'iPhone 15 Pro',
  productDescription: 'Used iPhone in excellent condition',
  productCategory: 'electronics',
  productPrice: 2_500_000,
  alertQuery: 'iPhone 15 Pro',
  alertCategory: 'electronics',
};

function result(
  providerId: AiProviderCallResult['providerId'],
  matched: boolean,
  score: number,
): AiProviderCallResult {
  return {
    providerId,
    model: providerId,
    matched,
    score,
    reason: matched ? 'Fits the alert.' : 'Does not fit the alert.',
    cached: false,
  };
}

class FakeProvider implements AiProvider {
  readonly calls: SemanticMatchInput[] = [];
  constructor(
    readonly id: AiProvider['id'],
    private readonly configured: boolean,
    private readonly impl: (input: SemanticMatchInput, signal: AbortSignal) => Promise<AiProviderCallResult>,
  ) {}

  isConfigured(): boolean {
    return this.configured;
  }

  async complete(input: SemanticMatchInput, signal: AbortSignal): Promise<AiProviderCallResult> {
    this.calls.push(input);
    return this.impl(input, signal);
  }
}

afterEach(() => {
  resetAiProviderHealth();
});

describe('AiProviderRouter', () => {
  it('skips Gemini immediately when it is not configured', async () => {
    const gemini = new FakeProvider('gemini', false, async () => result('gemini', true, 0.99));
    const pro = new FakeProvider('deepseek_pro', true, async () => result('deepseek_pro', true, 0.9));
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.91));
    const router = new AiProviderRouter([gemini, pro, flash]);

    const matched = await router.match(sample);
    expect(matched.providerId).toBe('deepseek_pro');
    expect(gemini.calls).toHaveLength(0);
    expect(pro.calls).toHaveLength(1);
    expect(flash.calls).toHaveLength(0);
  });

  it('does not call later providers after DeepSeek Pro succeeds', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => result('deepseek_pro', true, 0.88));
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.99));
    const dots = new FakeProvider('dots', true, async () => result('dots', true, 0.99));
    const matched = await new AiProviderRouter([pro, flash, dots]).match(sample);
    expect(matched.providerId).toBe('deepseek_pro');
    expect(flash.calls).toHaveLength(0);
    expect(dots.calls).toHaveLength(0);
  });

  it('fails over from DeepSeek Pro 503 to Flash', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('PROVIDER_UNAVAILABLE', 'AI HTTP 503');
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.8));
    const matched = await new AiProviderRouter([pro, flash]).match(sample);
    expect(matched.providerId).toBe('deepseek_flash');
    expect(pro.calls).toHaveLength(1);
    expect(flash.calls).toHaveLength(1);
  });

  it('does not fail over after a valid NO_MATCH', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => result('deepseek_pro', false, 0.2));
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.99));
    const matched = await new AiProviderRouter([pro, flash]).match(sample);
    expect(matched.matched).toBe(false);
    expect(matched.score).toBe(0.2);
    expect(flash.calls).toHaveLength(0);
  });

  it('calls the next provider after timeout', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('TIMEOUT', 'AI timeout for deepseek_pro');
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.77));
    const matched = await new AiProviderRouter([pro, flash]).match(sample);
    expect(matched.providerId).toBe('deepseek_flash');
  });

  it('puts a 429 provider into cooldown and skips it on the next request', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('RATE_LIMITED', 'AI HTTP 429', 429, 60);
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.8));
    const router = new AiProviderRouter([pro, flash]);
    await router.match(sample);
    expect(isProviderInCooldown('deepseek_pro')).toBe(true);

    const again = await router.match(sample);
    expect(again.providerId).toBe('deepseek_flash');
    expect(pro.calls).toHaveLength(1);
  });

  it('fails over on invalid JSON', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('INVALID_RESPONSE', 'matched must be a boolean');
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', false, 0.1));
    const matched = await new AiProviderRouter([pro, flash]).match(sample);
    expect(matched.providerId).toBe('deepseek_flash');
    expect(matched.matched).toBe(false);
  });

  it('throws when all configured providers fail', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('PROVIDER_UNAVAILABLE', 'AI HTTP 503');
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => {
      throw new AiProviderError('TIMEOUT', 'AI timeout');
    });
    await expect(new AiProviderRouter([pro, flash]).match(sample)).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });

  it('asks the queue to wait for cooldown instead of retrying immediately', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('PROVIDER_ERROR', 'AI HTTP 401', 401, 900);
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => {
      throw new AiProviderError('RATE_LIMITED', 'AI HTTP 429', 429, 60);
    });
    const router = new AiProviderRouter([pro, flash]);
    await expect(router.match(sample)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: expect.any(Number),
    });

    const again = await router.match(sample).catch((error: unknown) => error);
    expect(again).toMatchObject({
      retryAfterSeconds: expect.any(Number),
    });
    expect((again as AiProviderError).retryAfterSeconds ?? 0).toBeGreaterThanOrEqual(50);
    expect(pro.calls).toHaveLength(1);
    expect(flash.calls).toHaveLength(1);
  });

  it('uses Gemini first once it is configured', async () => {
    const gemini = new FakeProvider('gemini', true, async () => result('gemini', true, 0.93));
    const pro = new FakeProvider('deepseek_pro', true, async () => result('deepseek_pro', true, 0.99));
    const matched = await new AiProviderRouter([gemini, pro]).match(sample);
    expect(matched.providerId).toBe('gemini');
    expect(pro.calls).toHaveLength(0);
  });

  it('does not call Kimi when it is not configured', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => result('deepseek_pro', true, 0.8));
    const kimi = new FakeProvider('kimi', false, async () => result('kimi', true, 0.99));
    await new AiProviderRouter([pro, kimi]).match(sample);
    expect(kimi.calls).toHaveLength(0);
  });

  it('calls Kimi last when it is configured', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('PROVIDER_UNAVAILABLE', 'AI HTTP 503');
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => {
      throw new AiProviderError('PROVIDER_UNAVAILABLE', 'AI HTTP 503');
    });
    const dots = new FakeProvider('dots', true, async () => {
      throw new AiProviderError('PROVIDER_UNAVAILABLE', 'AI HTTP 503');
    });
    const kimi = new FakeProvider('kimi', true, async () => result('kimi', true, 0.8));
    const matched = await new AiProviderRouter([pro, flash, dots, kimi]).match(sample);
    expect(matched.providerId).toBe('kimi');
    expect(kimi.calls).toHaveLength(1);
  });

  it('skips a 401 provider for 15 minutes and calls the next provider', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => {
      throw new AiProviderError('PROVIDER_ERROR', 'AI HTTP 401', 401);
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.8));
    const router = new AiProviderRouter([pro, flash]);
    await router.match(sample);
    expect(isProviderInCooldown('deepseek_pro')).toBe(true);

    const again = await router.match(sample);
    expect(again.providerId).toBe('deepseek_flash');
    expect(pro.calls).toHaveLength(1);
  });

  it('times out a hanging provider and continues to the next one', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async (_input, signal) => {
      await new Promise<never>((_resolve, reject) => {
        signal.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      });
      return result('deepseek_pro', true, 0.99);
    });
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.81));
    const matched = await new AiProviderRouter([pro, flash], 30).match(sample);
    expect(matched.providerId).toBe('deepseek_flash');
    expect(pro.calls).toHaveLength(1);
  });

  it('returns exactly one result after a successful provider', async () => {
    const pro = new FakeProvider('deepseek_pro', true, async () => result('deepseek_pro', true, 0.88));
    const flash = new FakeProvider('deepseek_flash', true, async () => result('deepseek_flash', true, 0.99));
    const matched = await new AiProviderRouter([pro, flash]).match(sample);
    expect(matched).toEqual(
      expect.objectContaining({
        providerId: 'deepseek_pro',
        matched: true,
        score: 0.88,
      }),
    );
    expect(flash.calls).toHaveLength(0);
  });
});

describe('GeminiProvider configuration', () => {
  it('is not configured when GEMINI_API_KEY is empty', () => {
    const original = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = undefined;
    const fetchMock = vi.fn();
    try {
      const provider = new GeminiProvider(fetchMock as unknown as typeof fetch);
      expect(provider.isConfigured()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      env.GEMINI_API_KEY = original;
    }
  });

  it('skips Gemini HTTP entirely when the default router has no Gemini key', async () => {
    const snapshot = {
      gemini: env.GEMINI_API_KEY,
      pro: env.DEEPSEEK_PRO_API_KEY,
      flash: env.DEEPSEEK_FLASH_API_KEY,
      dots: env.DOTS_API_KEY,
      kimi: env.AI_KIMI_ENABLED,
      kimiKey: env.AI_API_KEY,
    };
    env.GEMINI_API_KEY = undefined;
    env.DEEPSEEK_PRO_API_KEY = 'test-deepseek-pro-key';
    env.DEEPSEEK_FLASH_API_KEY = undefined;
    env.DOTS_API_KEY = undefined;
    env.AI_KIMI_ENABLED = false;
    env.AI_API_KEY = undefined;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"matched":true,"score":0.91,"reason":"Clear fit"}' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    try {
      const matched = await AiProviderRouter.createDefault(fetchMock as unknown as typeof fetch).match(sample);
      expect(matched.providerId).toBe('deepseek_pro');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toContain('router.bynara.id');
      expect(String(fetchMock.mock.calls[0][0])).not.toContain('generativelanguage.googleapis.com');
    } finally {
      env.GEMINI_API_KEY = snapshot.gemini;
      env.DEEPSEEK_PRO_API_KEY = snapshot.pro;
      env.DEEPSEEK_FLASH_API_KEY = snapshot.flash;
      env.DOTS_API_KEY = snapshot.dots;
      env.AI_KIMI_ENABLED = snapshot.kimi;
      env.AI_API_KEY = snapshot.kimiKey;
    }
  });

  it('uses Gemini first when GEMINI_API_KEY is later configured', async () => {
    const snapshot = {
      gemini: env.GEMINI_API_KEY,
      pro: env.DEEPSEEK_PRO_API_KEY,
      flash: env.DEEPSEEK_FLASH_API_KEY,
      dots: env.DOTS_API_KEY,
      kimi: env.AI_KIMI_ENABLED,
    };
    env.GEMINI_API_KEY = 'later-configured-gemini-test-key';
    env.DEEPSEEK_PRO_API_KEY = 'test-deepseek-pro-key';
    env.DEEPSEEK_FLASH_API_KEY = undefined;
    env.DOTS_API_KEY = undefined;
    env.AI_KIMI_ENABLED = false;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: '{"matched":true,"score":0.94,"reason":"Gemini fit"}' }] } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    try {
      const matched = await AiProviderRouter.createDefault(fetchMock as unknown as typeof fetch).match(sample);
      expect(matched.providerId).toBe('gemini');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toContain('generativelanguage.googleapis.com');
      expect(String(fetchMock.mock.calls[0][0])).not.toContain('router.bynara.id');
    } finally {
      env.GEMINI_API_KEY = snapshot.gemini;
      env.DEEPSEEK_PRO_API_KEY = snapshot.pro;
      env.DEEPSEEK_FLASH_API_KEY = snapshot.flash;
      env.DOTS_API_KEY = snapshot.dots;
      env.AI_KIMI_ENABLED = snapshot.kimi;
    }
  });
});

describe('semantic payload parser', () => {
  it('parses fenced JSON as a valid semantic result', () => {
    const parsed = parseSemanticPayload('```json\n{"matched":false,"score":0.2,"reason":"Not a fit"}\n```');
    expect(parsed).toEqual({ matched: false, score: 0.2, reason: 'Not a fit' });
  });
});

describe('OpenAI-compatible response_format fallback', () => {
  it('retries the same provider without response_format when unsupported', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('response_format json_object is not supported', { status: 400 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"matched":true,"score":0.9,"reason":"Clear fit"}' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const parsed = await callOpenAiCompatible({
      providerId: 'deepseek_pro',
      apiKey: 'test-key',
      baseUrl: 'https://router.bynara.id/v1',
      model: 'deepseek-v4-pro-free',
      input: sample,
      fetchImpl: fetchMock as unknown as typeof fetch,
      signal: new AbortController().signal,
    });

    expect(parsed.matched).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as { response_format?: unknown };
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1].body)) as { response_format?: unknown };
    expect(firstBody.response_format).toEqual({ type: 'json_object' });
    expect(secondBody.response_format).toBeUndefined();
  });
});
