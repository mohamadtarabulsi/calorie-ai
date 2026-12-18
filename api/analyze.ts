import { randomUUID } from 'node:crypto';

import { CHECK_EFFORT, CHECK_MODEL, DEFAULT_MODEL, type Effort } from '../src/core/analysis';
import { analyzerFromEnv, createAnalyzer } from '../src/server/analyzer';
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

// ANALYZE_CHECK_MODEL is the second model the app asks about each photo after the first answer
// is on screen; the app blends the two totals. Set it to "off" to turn checks off.
const checkModel = env.ANALYZE_CHECK_MODEL || CHECK_MODEL;
const checker =
  checkModel === 'off'
    ? null
    : createAnalyzer({
        model: checkModel,
        effort: (env.ANALYZE_CHECK_EFFORT as Effort | undefined) || (checkModel === CHECK_MODEL ? CHECK_EFFORT : undefined),
        anthropicKey: env.ANTHROPIC_API_KEY || undefined,
        openrouterKey: env.OPENROUTER_API_KEY || undefined,
        openrouterBaseURL: env.OPENROUTER_BASE_URL || undefined,
        timeoutMs: 55_000,
        maxRetries: 0,
        makeId: randomUUID,
      });

const handler = createHandler({
  analyze: (input) => analyzer!.analyze(input),
  enabled: analyzer !== null && env.ANALYZE_ENABLED !== '0',
  perVisitor: new WindowLimiter(int(env.ANALYZE_PER_VISITOR, 10), 10 * 60 * 1000),
  daily: new DailyBudget(int(env.ANALYZE_DAILY_LIMIT, 300)),
  check: checker
    ? {
        analyze: (input) => checker.analyze(input),
        perVisitor: new WindowLimiter(int(env.ANALYZE_PER_VISITOR, 10), 10 * 60 * 1000),
        daily: new DailyBudget(int(env.ANALYZE_DAILY_LIMIT, 300)),
      }
    : undefined,
  allowedOrigins: (env.ALLOWED_ORIGINS ?? 'http://localhost:8081').split(',').map((s) => s.trim()).filter(Boolean),
});

export const POST = handler.post;
export const OPTIONS = handler.options;
