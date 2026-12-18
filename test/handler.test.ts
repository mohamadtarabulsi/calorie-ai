import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';

import type { MealInput } from '../src/core/analysis';
import { composeHint, PLATE_GRAMS } from '../src/core/hints';
import { MAX_HINT } from '../src/lib/limits';
import { AnalysisError, readMessage, type AnalyzeOutcome } from '../src/server/analyze';
import { createHandler, type HandlerDeps } from '../src/server/handler';
import { DailyBudget, WindowLimiter } from '../src/server/limits';

const IMAGE = 'A'.repeat(400);

const outcome: AnalyzeOutcome = {
  result: {
    isFood: true,
    title: 'Rice bowl',
    items: [{ id: 'x', name: 'rice', grams: 150, per100g: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }, confidence: 'high' }],
    notes: '',
    warnings: [],
    model: 'claude-opus-5-5',
  },
  usage: { inputTokens: 1200, outputTokens: 400, cacheReadTokens: 0, cacheWriteTokens: 0 },
  latencyMs: 900,
  servedBy: 'claude-opus-5-5',
};

function setup(over: Partial<HandlerDeps> = {}) {
  const analyze = vi.fn(async (_input: MealInput) => outcome);
  const deps: HandlerDeps = {
    analyze,
    enabled: true,
    perVisitor: new WindowLimiter(3, 60_000),
    daily: new DailyBudget(100),
    allowedOrigins: ['http://localhost:8081'],
    log: () => {},
    ...over,
  };
  return { handler: createHandler(deps), analyze };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://calorie.example/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'calorie.example', 'x-forwarded-for': '1.2.3.4', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('POST /api/analyze', () => {
  it('analyzes a photo and returns items', async () => {
    const { handler, analyze } = setup();
    const res = await handler.post(post({ kind: 'photo', image: IMAGE, mediaType: 'image/jpeg', hint: 'no sauce' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ title: 'Rice bowl', ms: 900 });
    expect(analyze).toHaveBeenCalledWith({ kind: 'photo', imageBase64: IMAGE, mediaType: 'image/jpeg', hint: 'no sauce' });
  });

  it('accepts the food-weight sentence in front of a full hint', async () => {
    const { handler, analyze } = setup();
    const hint = composeHint(PLATE_GRAMS.max, 'x'.repeat(MAX_HINT));
    const res = await handler.post(post({ kind: 'photo', image: IMAGE, mediaType: 'image/jpeg', hint }));
    expect(res.status).toBe(200);
    expect(analyze).toHaveBeenCalledWith({ kind: 'photo', imageBase64: IMAGE, mediaType: 'image/jpeg', hint });
  });

  it('analyzes a description', async () => {
    const { handler, analyze } = setup();
    const res = await handler.post(post({ kind: 'text', text: 'two eggs and toast' }));
    expect(res.status).toBe(200);
    expect(analyze).toHaveBeenCalledWith({ kind: 'text', text: 'two eggs and toast' });
  });

  it('rejects bad bodies without calling the model', async () => {
    const { handler, analyze } = setup();
    for (const body of ['nope', { kind: 'text', text: 'x' }, { kind: 'photo', image: 'short', mediaType: 'image/jpeg' }, { kind: 'photo', image: IMAGE, mediaType: 'image/gif' }, { kind: 'text', text: 'y'.repeat(501) }]) {
      expect((await handler.post(post(body))).status).toBe(400);
    }
    expect((await handler.post(post({ kind: 'photo', image: '!'.repeat(400), mediaType: 'image/jpeg' }))).status).toBe(400);
    expect(analyze).not.toHaveBeenCalled();
  });

  it('blocks other sites but allows its own origin, listed origins and native apps', async () => {
    const { handler } = setup();
    const body = { kind: 'text', text: 'banana' };
    expect((await handler.post(post(body, { origin: 'https://evil.example' }))).status).toBe(403);
    expect((await handler.post(post(body, { origin: 'https://calorie.example' }))).status).toBe(200);
    const listed = await handler.post(post(body, { origin: 'http://localhost:8081' }));
    expect(listed.status).toBe(200);
    expect(listed.headers.get('access-control-allow-origin')).toBe('http://localhost:8081');
    expect((await handler.post(post(body))).status).toBe(200);
    // Behind a proxy the host header can differ; the forwarded host still counts as the site's own.
    expect((await handler.post(post(body, { origin: 'https://calorie-ai.vercel.app', host: 'internal', 'x-forwarded-host': 'calorie-ai.vercel.app', 'x-forwarded-for': '5.6.7.8' }))).status).toBe(200);
  });

  it('limits each visitor', async () => {
    const { handler } = setup();
    const body = { kind: 'text', text: 'banana' };
    for (let i = 0; i < 3; i++) expect((await handler.post(post(body))).status).toBe(200);
    const res = await handler.post(post(body));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    expect((await handler.post(post(body, { 'x-forwarded-for': '5.6.7.8' }))).status).toBe(200);
  });

  it('stops at the daily budget', async () => {
    const { handler } = setup({ daily: new DailyBudget(1) });
    const body = { kind: 'text', text: 'banana' };
    expect((await handler.post(post(body))).status).toBe(200);
    expect((await handler.post(post(body, { 'x-forwarded-for': '9.9.9.9' }))).status).toBe(429);
  });

  it('sends checks to the second model under their own limits', async () => {
    const checkOutcome = { ...outcome, servedBy: 'qwen/qwen3.8-flash' };
    const second = vi.fn(async (_input: MealInput) => checkOutcome);
    const { handler, analyze } = setup({
      perVisitor: new WindowLimiter(1, 60_000),
      check: { analyze: second, perVisitor: new WindowLimiter(1, 60_000), daily: new DailyBudget(100) },
    });
    const photo = { kind: 'photo', image: IMAGE, mediaType: 'image/jpeg' };
    expect((await handler.post(post(photo))).status).toBe(200);
    expect((await handler.post(post({ ...photo, check: true }))).status).toBe(200);
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    // Each kind has used its one request in this window.
    expect((await handler.post(post({ ...photo, check: true }))).status).toBe(429);
    expect((await handler.post(post(photo))).status).toBe(429);
  });

  it('answers 404 to a check when checks are off; a description ignores the flag', async () => {
    const { handler, analyze } = setup();
    expect((await handler.post(post({ kind: 'photo', image: IMAGE, mediaType: 'image/jpeg', check: true }))).status).toBe(404);
    expect((await handler.post(post({ kind: 'text', text: 'banana', check: true }))).status).toBe(200);
    expect(analyze).toHaveBeenCalledTimes(1);
  });

  it('can be switched off', async () => {
    const { handler } = setup({ enabled: false });
    expect((await handler.post(post({ kind: 'text', text: 'banana' }))).status).toBe(503);
  });

  it('maps failures to clear status codes', async () => {
    const cases: [unknown, number][] = [
      [new AnalysisError('no', 'refusal'), 422],
      [new AnalysisError('cut', 'truncated'), 502],
      [new Anthropic.RateLimitError(429, undefined, 'slow down', new Headers()), 503],
      [new Anthropic.APIConnectionTimeoutError(), 504],
      [new Error('boom'), 500],
    ];
    for (const [err, status] of cases) {
      const { handler } = setup({ analyze: async () => { throw err; } });
      const res = await handler.post(post({ kind: 'text', text: 'banana' }));
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBeTruthy();
    }
  });
});

describe('readMessage', () => {
  const message = (over: Record<string, unknown> = {}) => ({
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text: JSON.stringify({ is_food: true, title: 'Toast', notes: '', items: [{ name: 'toast', grams: 30, kcal_per_100g: 270, protein_g_per_100g: 9, carbs_g_per_100g: 50, fat_g_per_100g: 3.5, confidence: 'high' }] }) },
    ],
    usage: { input_tokens: 10, output_tokens: 20 },
    ...over,
  });

  it('reads the text block and usage', () => {
    const { result, usage } = readMessage(message(), () => 'id');
    expect(result.items[0].name).toBe('toast');
    expect(usage).toEqual({ inputTokens: 10, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 });
  });

  it('turns refusals, cut-off answers and bad JSON into AnalysisError', () => {
    expect(() => readMessage(message({ stop_reason: 'refusal' }), () => 'id')).toThrow(AnalysisError);
    expect(() => readMessage(message({ stop_reason: 'max_tokens' }), () => 'id')).toThrow(/cut off/);
    expect(() => readMessage(message({ content: [{ type: 'text', text: '{"a":1}' }] }), () => 'id')).toThrow(/format/);
    expect(() => readMessage(message({ content: [] }), () => 'id')).toThrow(/no text/);
  });
});
