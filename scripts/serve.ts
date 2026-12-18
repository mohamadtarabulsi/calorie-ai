/**
 * Serves the exported web app and the /api/analyze endpoint on one port, the way Vercel does.
 *   npm run build:web && npm run serve           real model, needs ANTHROPIC_API_KEY or OPENROUTER_API_KEY
 *   npm run build:web && npm run serve -- --fake  canned answers, no key, for UI work and tests
 */
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { CHECK_EFFORT, CHECK_MODEL, DEFAULT_MODEL, type MealInput } from '../src/core/analysis';
import type { AnalyzeOutcome } from '../src/server/analyze';
import { analyzerFromEnv, createAnalyzer } from '../src/server/analyzer';
import { createHandler } from '../src/server/handler';
import { DailyBudget, WindowLimiter } from '../src/server/limits';

const { values } = parseArgs({
  options: { port: { type: 'string', default: '8787' }, fake: { type: 'boolean', default: false }, delay: { type: 'string', default: '1200' } },
});

const DIST = path.resolve('dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

/** The fake check answers later and a little higher, so the blend shows on screen. */
function fakeCheck(input: MealInput): Promise<AnalyzeOutcome> {
  return fakeAnalyze(input, 3 * Number(values.delay), 1.25);
}

function fakeAnalyze(input: MealInput, delay = Number(values.delay), more = 1): Promise<AnalyzeOutcome> {
  const items =
    input.kind === 'text'
      ? [{ name: input.text.slice(0, 40), grams: 150, per100g: { kcal: 180, protein: 8, carbs: 22, fat: 6 } }]
      : [
          { name: 'scrambled eggs', grams: 160, per100g: { kcal: 149, protein: 10, carbs: 1.6, fat: 11 } },
          { name: 'bacon, pan-fried', grams: 30, per100g: { kcal: 541, protein: 37, carbs: 1.4, fat: 42 } },
          { name: 'mixed greens with vinaigrette', grams: 70, per100g: { kcal: 60, protein: 1.5, carbs: 5, fat: 4 } },
        ];
  return new Promise((resolve) =>
    setTimeout(
      () =>
        resolve({
          result: {
            isFood: true,
            title: input.kind === 'text' ? 'Described meal' : 'Eggs, bacon and greens',
            items: items.map((i) => ({ ...i, grams: Math.round(i.grams * more), id: randomUUID(), confidence: 'medium' as const })),
            notes: 'Canned answer from the local fake server.',
            warnings: [],
            model: 'fake',
          },
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
          latencyMs: delay,
          servedBy: more === 1 ? 'fake' : 'fake-check',
        }),
      delay,
    ),
  );
}

const analyzer = values.fake
  ? null
  : analyzerFromEnv(process.env, { model: DEFAULT_MODEL, timeoutMs: 60_000, maxRetries: 2, makeId: randomUUID });
if (!values.fake && !analyzer) {
  console.error('Set ANTHROPIC_API_KEY or OPENROUTER_API_KEY, or run with --fake.');
  process.exit(1);
}
const checker = values.fake
  ? null
  : createAnalyzer({
      model: CHECK_MODEL,
      effort: CHECK_EFFORT,
      openrouterKey: process.env.OPENROUTER_API_KEY,
      openrouterBaseURL: process.env.OPENROUTER_BASE_URL,
      timeoutMs: 55_000,
      maxRetries: 0,
      makeId: randomUUID,
    });
if (analyzer) console.log(`model ${analyzer.model} via ${analyzer.provider}, effort ${analyzer.effort ?? 'model default'}`);
const handler = createHandler({
  analyze: (input) => (analyzer ? analyzer.analyze(input) : fakeAnalyze(input)),
  enabled: true,
  perVisitor: new WindowLimiter(1000, 60_000),
  daily: new DailyBudget(10_000),
  check: {
    analyze: (input) => (checker ? checker.analyze(input) : fakeCheck(input)),
    perVisitor: new WindowLimiter(1000, 60_000),
    daily: new DailyBudget(10_000),
  },
  allowedOrigins: [],
  log: (e) => console.log(JSON.stringify(e)),
});

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
  if (url.pathname === '/api/analyze') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
    });
    const response = req.method === 'OPTIONS' ? await handler.options(request) : await handler.post(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(Number(values.port), () => {
  console.log(`http://localhost:${values.port} (${values.fake ? 'fake answers' : 'real model'})`);
});
