/**
 * One-shot TokenRouter smoke test. Does not print the API key.
 */
import 'dotenv/config';

async function main(): Promise<void> {
  const key = process.env.AI_API_KEY;
  const base = (process.env.AI_BASE_URL ?? '').replace(/\/$/, '');
  const model = process.env.AI_MODEL ?? '';

  if (!key || !base) {
    console.error('Missing AI_API_KEY or AI_BASE_URL');
    process.exit(1);
  }

  const started = Date.now();
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Reply ONLY with JSON: {"matched":boolean,"score":number,"reason":string}. score 0..1.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            product: {
              title: 'iPhone 15 Pro',
              description: 'Used iPhone 15 Pro 256GB, excellent condition',
              category: 'electronics',
              price: 2500000,
            },
            alert: { query: 'iPhone 15 Pro', category: 'electronics' },
          }),
        },
      ],
    }),
  });

  const text = await response.text();
  console.log(
    JSON.stringify(
      {
        status: response.status,
        model,
        baseUrl: base,
        latencyMs: Date.now() - started,
        bodyPreview: text.slice(0, 400),
      },
      null,
      2,
    ),
  );

  if (!response.ok) process.exit(1);
}

main().catch((error) => {
  console.error('AI_SMOKE_FAIL', error instanceof Error ? error.message : error);
  process.exit(1);
});
