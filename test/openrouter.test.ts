import { describe, expect, it, vi } from 'vitest';

import { AnalysisError } from '../src/server/analyze';
import { DEFAULT_MODEL, defaultEffort } from '../src/core/analysis';
import { createAnalyzer, resolveModel, toOpenRouterId } from '../src/server/analyzer';
import { createHandler } from '../src/server/handler';
import { DailyBudget, WindowLimiter } from '../src/server/limits';
import {
  buildOpenRouterRequest,
  createCompletion,
  extractJson,
  OpenRouterError,
  readCompletion,
  type Completion,
} from '../src/server/openrouter';

const answer = {
  is_food: true,
  title: 'Rice bowl',
  items: [
    { name: 'white rice', grams: 200, kcal_per_100g: 130, protein_g_per_100g: 2.7, carbs_g_per_100g: 28, fat_g_per_100g: 0.3, confidence: 'high' },
  ],
  notes: 'Assumed plain rice.',
};

const completion = (content: string, extra: Partial<Completion> = {}): Completion => ({
  model: 'google/gemini-3.1-flash-lite',
  choices: [{ finish_reason: 'stop', message: { content } }],
  usage: { prompt_tokens: 1400, completion_tokens: 300, cost: 0.00078, prompt_tokens_details: { cached_tokens: 0 } },
  ...extra,
});

let n = 0;
const makeId = () => `id${++n}`;

describe('buildOpenRouterRequest', () => {
  it('sends the photo as a data URI with the shared prompt and a strict schema', () => {
    const body = buildOpenRouterRequest(
      { kind: 'photo', imageBase64: 'QUJD', mediaType: 'image/jpeg', hint: 'no sauce' },
      { model: 'google/gemini-3.1-flash-lite', effort: 'medium' },
    );
    expect(body.messages[0]).toMatchObject({ role: 'system' });
    const parts = body.messages[1].content as Array<{ type: string; image_url?: { url: string }; text?: string }>;
    expect(parts[0].image_url?.url).toBe('data:image/jpeg;base64,QUJD');
    expect(parts[1].text).toContain('no sauce');
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.reasoning).toEqual({ effort: 'medium', exclude: true });
    expect(body.provider).toEqual({ require_parameters: true });
    // Every enum carries a type for providers that translate the schema.
    const items = (body.response_format.json_schema.schema as any).properties.items.items;
    expect(items.properties.confidence).toMatchObject({ type: 'string', enum: ['low', 'medium', 'high'] });
  });

  it('leaves reasoning out when no effort is given', () => {
    const body = buildOpenRouterRequest({ kind: 'text', text: 'two eggs' }, { model: 'qwen/qwen3.8-flash' });
    expect('reasoning' in body).toBe(false);
  });
});

describe('extractJson', () => {
  it('handles bare, fenced and padded JSON', () => {
    expect(extractJson('{"a":1}')).toBe('{"a":1}');
    expect(extractJson('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJson('Here it is: {"a":1} Thanks.')).toBe('{"a":1}');
  });
});

describe('readCompletion', () => {
  it('reads items, the served model and the reported cost', () => {
    const { result, usage, servedBy } = readCompletion(completion(JSON.stringify(answer)), 'google/gemini-3.1-flash-lite', makeId);
    expect(result.isFood).toBe(true);
    expect(result.items[0]).toMatchObject({ name: 'white rice', grams: 200 });
    expect(servedBy).toBe('google/gemini-3.1-flash-lite');
    expect(usage).toMatchObject({ inputTokens: 1400, outputTokens: 300, costUsd: 0.00078 });
  });

  it('accepts JSON in a code fence', () => {
    const { result } = readCompletion(completion('```json\n' + JSON.stringify(answer) + '\n```'), 'x/y', makeId);
    expect(result.title).toBe('Rice bowl');
  });

  it('turns a refusal, a cut-off answer and bad JSON into analysis errors', () => {
    const refusal = completion('', { choices: [{ finish_reason: 'stop', message: { content: null, refusal: 'No.' } }] });
    expect(() => readCompletion(refusal, 'x/y', makeId)).toThrow(AnalysisError);
    const cut = completion('{"is_food": tr', { choices: [{ finish_reason: 'length', message: { content: '{"is_food": tr' } }] });
    expect(() => readCompletion(cut, 'x/y', makeId)).toThrowError(/cut off/);
    expect(() => readCompletion(completion('not json'), 'x/y', makeId)).toThrowError(/expected format/);
  });

  it('turns a provider error into an OpenRouterError', () => {
    const failed = completion('', { choices: [{ finish_reason: 'error', error: { code: 502, message: 'upstream down' } }] });
    expect(() => readCompletion(failed, 'x/y', makeId)).toThrow(OpenRouterError);
  });
});

describe('createCompletion', () => {
  const body = buildOpenRouterRequest({ kind: 'text', text: 'toast' }, { model: 'x/y' });

  it('retries a 429 and then returns the answer', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'slow down' } }), { status: 429, headers: { 'retry-after': '0' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify(completion('{}')), { status: 200 }));
    const out = await createCompletion({ apiKey: 'k', fetch, maxRetries: 2 }, body);
    expect(out.choices?.[0].message?.content).toBe('{}');
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer k');
  });

  it('does not retry a 400 and keeps the provider message', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'bad schema' } }), { status: 400 }));
    await expect(createCompletion({ apiKey: 'k', fetch }, body)).rejects.toMatchObject({ status: 400, message: 'bad schema' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports a timeout as status 408', async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    await expect(createCompletion({ apiKey: 'k', fetch: fetch as typeof globalThis.fetch, timeoutMs: 20, maxRetries: 0 }, body)).rejects.toMatchObject({
      status: 408,
    });
  });
});

describe('resolveModel', () => {
  it('sends ids with a slash to OpenRouter and Claude ids to whichever key is set', () => {
    expect(toOpenRouterId('claude-haiku-5-5')).toBe('anthropic/claude-haiku-5.5');
    expect(toOpenRouterId('claude-opus-5')).toBe('anthropic/claude-opus-5');
    expect(resolveModel('google/gemini-3.1-flash-lite', { openrouter: 'k' })).toEqual({ provider: 'openrouter', model: 'google/gemini-3.1-flash-lite' });
    expect(resolveModel('google/gemini-3.1-flash-lite', { anthropic: 'k' })).toBeNull();
    expect(resolveModel('claude-haiku-5-5', { anthropic: 'a', openrouter: 'o' })).toEqual({ provider: 'anthropic', model: 'claude-haiku-5-5' });
    expect(resolveModel('claude-haiku-5-5', { openrouter: 'o' })).toEqual({ provider: 'openrouter', model: 'anthropic/claude-haiku-5.5' });
    expect(resolveModel('claude-haiku-5-5', {})).toBeNull();
  });
});

describe('default effort', () => {
  it('sends medium for the default model and Claude, and nothing for other models', () => {
    expect(defaultEffort(DEFAULT_MODEL)).toBe('medium');
    expect(defaultEffort('claude-haiku-5-5')).toBe('medium');
    expect(defaultEffort('anthropic/claude-haiku-5.5')).toBe('medium');
    expect(defaultEffort('openai/gpt-6-luna')).toBeUndefined();
  });

  it('lets ANALYZE_EFFORT win over the default', () => {
    const base = { openrouterKey: 'k', timeoutMs: 1000, maxRetries: 0, makeId: () => 'id' };
    expect(createAnalyzer({ ...base, model: DEFAULT_MODEL })?.effort).toBe('medium');
    expect(createAnalyzer({ ...base, model: DEFAULT_MODEL, effort: 'low' })?.effort).toBe('low');
    expect(createAnalyzer({ ...base, model: 'mistralai/mistral-5-flash' })?.effort).toBeUndefined();
  });
});

describe('handler with OpenRouter errors', () => {
  const run = async (status: number) => {
    const handler = createHandler({
      analyze: async () => {
        throw new OpenRouterError('x', status);
      },
      enabled: true,
      perVisitor: new WindowLimiter(100, 60_000),
      daily: new DailyBudget(100),
      allowedOrigins: [],
      log: () => {},
    });
    const res = await handler.post(
      new Request('https://calorie.example/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'calorie.example' },
        body: JSON.stringify({ kind: 'text', text: 'two eggs' }),
      }),
    );
    return res.status;
  };

  it('maps busy, out of credit, timeout and other failures', async () => {
    expect(await run(429)).toBe(503);
    expect(await run(402)).toBe(503);
    expect(await run(408)).toBe(504);
    expect(await run(400)).toBe(502);
  });
});
