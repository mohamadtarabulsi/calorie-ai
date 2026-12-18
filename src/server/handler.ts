import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import type { MealInput } from '../core/analysis';
import { MAX_HINT, MAX_HINT_SENT, MAX_TEXT } from '../lib/limits';
import type { AnalysisResult } from '../core/types';
import { AnalysisError, type AnalyzeOutcome } from './analyze';
import { DailyBudget, WindowLimiter } from './limits';
import { OpenRouterError } from './openrouter';

/** About 2.2 MB of image once decoded. The app sends a 1024 px JPEG, usually 100 to 250 KB. */
export const MAX_IMAGE_BASE64 = 3_000_000;
export { MAX_HINT, MAX_HINT_SENT, MAX_TEXT };

const BodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('photo'),
    image: z.string().min(100).max(MAX_IMAGE_BASE64),
    mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    hint: z.string().max(MAX_HINT_SENT).optional(),
    /** Ask the second model instead of the first: the app blends its total with the first answer. */
    check: z.literal(true).optional(),
  }),
  z.object({
    kind: z.literal('text'),
    text: z.string().trim().min(2).max(MAX_TEXT),
  }),
]);

export type AnalyzeRequestBody = z.infer<typeof BodySchema>;

export type HandlerDeps = {
  analyze: (input: MealInput) => Promise<AnalyzeOutcome>;
  enabled: boolean;
  perVisitor: WindowLimiter;
  daily: DailyBudget;
  /**
   * The second model for photo checks, with its own limits so a check never uses up a
   * visitor's meals. Left out, checks answer 404 and the app keeps the first estimate.
   */
  check?: {
    analyze: (input: MealInput) => Promise<AnalyzeOutcome>;
    perVisitor: WindowLimiter;
    daily: DailyBudget;
  };
  /** Extra origins allowed to call from a browser, such as the Expo dev server. */
  allowedOrigins: readonly string[];
  log?: (entry: Record<string, unknown>) => void;
};

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function visitorKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip') || 'unknown';
}

/**
 * Browsers always send Origin on a cross-site POST. Allow the site's own origin and the listed
 * ones. Native apps send no Origin and are held to the same rate limits.
 */
export function originAllowed(request: Request, allowed: readonly string[]): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  if (allowed.includes(origin)) return true;
  try {
    const host = new URL(origin).host;
    const own = [request.headers.get('x-forwarded-host'), request.headers.get('host'), new URL(request.url).host];
    return own.includes(host);
  } catch {
    return false;
  }
}

function corsHeaders(request: Request, allowed: readonly string[]): Record<string, string> {
  const origin = request.headers.get('origin');
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    vary: 'Origin',
  };
}

export function createHandler(deps: HandlerDeps) {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  async function options(request: Request): Promise<Response> {
    return new Response(null, { status: 204, headers: corsHeaders(request, deps.allowedOrigins) });
  }

  async function post(request: Request): Promise<Response> {
    const cors = corsHeaders(request, deps.allowedOrigins);
    const reply = (status: number, body: unknown, extra: Record<string, string> = {}) =>
      json(status, body, { ...cors, ...extra });

    if (!deps.enabled) return reply(503, { error: 'Meal analysis is turned off right now.' });
    if (!originAllowed(request, deps.allowedOrigins)) return reply(403, { error: 'Not allowed from this site.' });

    const length = Number(request.headers.get('content-length') ?? 0);
    if (length > MAX_IMAGE_BASE64 + 10_000) return reply(413, { error: 'That photo is too large.' });

    let body: AnalyzeRequestBody;
    try {
      body = BodySchema.parse(await request.json());
    } catch {
      return reply(400, { error: 'Send a photo or a short description of the meal.' });
    }
    if (body.kind === 'photo' && !BASE64.test(body.image)) {
      return reply(400, { error: 'The photo could not be read.' });
    }

    const isCheck = body.kind === 'photo' && body.check === true;
    if (isCheck && !deps.check) return reply(404, { error: 'Second checks are off.' });
    const limits = isCheck ? deps.check! : deps;

    const visit = limits.perVisitor.take(visitorKey(request));
    if (!visit.ok) {
      return reply(
        429,
        { error: `Too many meals in a short time. Try again in ${visit.retryAfterSec} seconds.` },
        { 'retry-after': String(visit.retryAfterSec) },
      );
    }
    if (!limits.daily.take()) {
      return reply(429, { error: 'The demo has reached its limit for today. Try again tomorrow.' });
    }

    const input: MealInput =
      body.kind === 'photo'
        ? { kind: 'photo', imageBase64: body.image, mediaType: body.mediaType, hint: body.hint }
        : { kind: 'text', text: body.text };

    try {
      const outcome = await (isCheck ? deps.check!.analyze : deps.analyze)(input);
      log({
        event: isCheck ? 'check' : 'analyze',
        kind: input.kind,
        model: outcome.servedBy,
        ms: outcome.latencyMs,
        inputTokens: outcome.usage.inputTokens,
        outputTokens: outcome.usage.outputTokens,
        items: outcome.result.items.length,
        warnings: outcome.result.warnings.length,
      });
      const payload: AnalysisResult & { ms: number } = { ...outcome.result, ms: outcome.latencyMs };
      return reply(200, payload);
    } catch (err) {
      return reply(...errorResponse(err, input.kind, log));
    }
  }

  return { post, options };
}

function errorResponse(
  err: unknown,
  kind: MealInput['kind'],
  log: (entry: Record<string, unknown>) => void,
): [number, { error: string }] {
  if (err instanceof AnalysisError) {
    log({ event: 'analyze_failed', kind, reason: err.code });
    if (err.code === 'refusal') return [422, { error: 'This one could not be analyzed. Try a different photo.' }];
    return [502, { error: 'The estimate came back incomplete. Please try again.' }];
  }
  if (err instanceof OpenRouterError) {
    log({ event: 'analyze_failed', kind, reason: 'openrouter', status: err.status });
    if (err.status === 408) return [504, { error: 'That took too long. Please try again.' }];
    if (err.status === 402) return [503, { error: 'Meal analysis is paused right now.' }];
    if (err.status === 429 || err.status >= 500) return [503, { error: 'The model is busy. Please try again in a minute.' }];
    return [502, { error: 'Something went wrong with the estimate. Please try again.' }];
  }
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) {
    log({ event: 'analyze_failed', kind, reason: 'upstream_busy', status: err.status });
    return [503, { error: 'The model is busy. Please try again in a minute.' }];
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    log({ event: 'analyze_failed', kind, reason: 'timeout' });
    return [504, { error: 'That took too long. Please try again.' }];
  }
  if (err instanceof Anthropic.APIError) {
    log({ event: 'analyze_failed', kind, reason: 'upstream_error', status: err.status });
    return [502, { error: 'Something went wrong with the estimate. Please try again.' }];
  }
  log({ event: 'analyze_failed', kind, reason: 'unknown', message: String(err) });
  return [500, { error: 'Something went wrong. Please try again.' }];
}
