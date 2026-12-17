import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';

import { DEFAULT_EFFORT, DEFAULT_MODEL, type Effort } from '../src/core/analysis';
import { analyzeMeal } from '../src/server/analyze';
import { createHandler } from '../src/server/handler';
import { DailyBudget, WindowLimiter } from '../src/server/limits';

const env = process.env;
const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

const client = new Anthropic({ maxRetries: 1 });
const model = env.ANALYZE_MODEL || DEFAULT_MODEL;
const effort = (env.ANALYZE_EFFORT as Effort) || DEFAULT_EFFORT;

const handler = createHandler({
  analyze: (input) => analyzeMeal(client, input, { model, effort }, randomUUID, { timeout: 45_000 }),
  enabled: Boolean(env.ANTHROPIC_API_KEY) && env.ANALYZE_ENABLED !== '0',
  perVisitor: new WindowLimiter(int(env.ANALYZE_PER_VISITOR, 10), 10 * 60 * 1000),
  daily: new DailyBudget(int(env.ANALYZE_DAILY_LIMIT, 300)),
  allowedOrigins: (env.ALLOWED_ORIGINS ?? 'http://localhost:8081').split(',').map((s) => s.trim()).filter(Boolean),
});

export const POST = handler.post;
export const OPTIONS = handler.options;
