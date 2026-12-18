import { randomUUID } from 'node:crypto';

import { DEFAULT_MODEL } from '../src/core/analysis';
import { analyzerFromEnv } from '../src/server/analyzer';
import { createHandler } from '../src/server/handler';
import { DailyBudget, WindowLimiter } from '../src/server/limits';

const env = process.env;
const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

// ANALYZE_MODEL picks the model: a Claude id such as claude-haiku-5-5, or any OpenRouter id such
// as google/gemini-3.1-flash-lite. Either ANTHROPIC_API_KEY or OPENROUTER_API_KEY must be set.
const analyzer = analyzerFromEnv(env, { model: DEFAULT_MODEL, timeoutMs: 45_000, maxRetries: 1, makeId: randomUUID });

const handler = createHandler({
  analyze: (input) => analyzer!.analyze(input),
  enabled: analyzer !== null && env.ANALYZE_ENABLED !== '0',
  perVisitor: new WindowLimiter(int(env.ANALYZE_PER_VISITOR, 10), 10 * 60 * 1000),
  daily: new DailyBudget(int(env.ANALYZE_DAILY_LIMIT, 300)),
  allowedOrigins: (env.ALLOWED_ORIGINS ?? 'http://localhost:8081').split(',').map((s) => s.trim()).filter(Boolean),
});

export const POST = handler.post;
export const OPTIONS = handler.options;
