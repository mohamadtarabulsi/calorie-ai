/**
 * OpenRouter: one key for models from many labs (Google, OpenAI, Anthropic, Qwen, Mistral...)
 * through an OpenAI-style chat completions API. https://openrouter.ai/docs
 *
 * The request asks for the same JSON schema and uses the same system prompt as the Claude API
 * path, and the answer goes through the same checks, so results from any model are comparable.
 */
import {
  OUTPUT_JSON_SCHEMA,
  parseModelText,
  promptText,
  SYSTEM_PROMPT,
  toResult,
  type Effort,
  type MealInput,
} from '../core/analysis';
import type { AnalysisResult } from '../core/types';
import { AnalysisError, type AnalyzeOutcome, type Usage } from './analyze';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export type OpenRouterOptions = {
  model: string;
  /** Leave out to use the model's own default reasoning effort. */
  effort?: Effort;
  maxTokens?: number;
};

export type OpenRouterConfig = {
  apiKey: string;
  baseURL?: string;
  /** Retries after a 429 or a 5xx, with backoff. */
  maxRetries?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

/** An HTTP error from OpenRouter, or a timeout (status 408). */
export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

/**
 * Some providers behind OpenRouter translate the schema into their own format and want a type
 * on every enum. Adding `"type": "string"` changes nothing for the ones that don't.
 */
function typedEnums(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(typedEnums);
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) out[key] = typedEnums(value);
    if (Array.isArray(out.enum) && !('type' in out)) out.type = 'string';
    return out;
  }
  return node;
}

export const OPENROUTER_SCHEMA = typedEnums(OUTPUT_JSON_SCHEMA) as Record<string, unknown>;

export function buildOpenRouterRequest(input: MealInput, opts: OpenRouterOptions) {
  const text = { type: 'text' as const, text: promptText(input) };
  const content =
    input.kind === 'photo'
      ? [{ type: 'image_url' as const, image_url: { url: `data:${input.mediaType};base64,${input.imageBase64}` } }, text]
      : [text];
  return {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 16000,
    messages: [
      { role: 'system' as const, content: SYSTEM_PROMPT },
      { role: 'user' as const, content },
    ],
    response_format: {
      type: 'json_schema' as const,
      json_schema: { name: 'meal_analysis', strict: true, schema: OPENROUTER_SCHEMA },
    },
    ...(opts.effort ? { reasoning: { effort: opts.effort, exclude: true } } : {}),
    // Only route to providers that honor every parameter above, structured output included.
    provider: { require_parameters: true },
  };
}

export type Completion = {
  model?: string;
  provider?: string;
  choices?: Array<{
    finish_reason?: string | null;
    message?: { content?: string | null; refusal?: string | null };
    error?: { code?: number; message?: string };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    cost?: number;
    prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
  };
  error?: { code?: number; message?: string };
};

/** Models usually return bare JSON; a few wrap it in a code fence or add a sentence. */
export function extractJson(text: string): string {
  const t = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t);
  if (fenced) return fenced[1];
  if (t.startsWith('{')) return t;
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

export function readCompletion(
  completion: Completion,
  requestedModel: string,
  makeId: () => string,
): { result: AnalysisResult; usage: Usage; servedBy: string } {
  const choice = completion.choices?.[0];
  if (!choice) {
    const err = completion.error;
    throw new OpenRouterError(err?.message ?? 'The answer had no choices.', err?.code ?? 502);
  }
  if (choice.error) throw new OpenRouterError(choice.error.message ?? 'The provider failed.', choice.error.code ?? 502);
  if (choice.message?.refusal || choice.finish_reason === 'content_filter') {
    throw new AnalysisError('The model declined to analyze this input.', 'refusal');
  }
  if (choice.finish_reason === 'length') {
    throw new AnalysisError('The answer was cut off before it finished.', 'truncated');
  }
  const text = choice.message?.content;
  if (!text) throw new AnalysisError('The answer had no text.', 'bad_output');

  let raw;
  try {
    raw = parseModelText(extractJson(text));
  } catch {
    throw new AnalysisError('The answer did not match the expected format.', 'bad_output');
  }

  const servedBy = completion.model || requestedModel;
  const u = completion.usage ?? {};
  return {
    result: toResult(raw, servedBy, makeId),
    usage: {
      inputTokens: u.prompt_tokens ?? 0,
      outputTokens: u.completion_tokens ?? 0,
      cacheReadTokens: u.prompt_tokens_details?.cached_tokens ?? 0,
      cacheWriteTokens: u.prompt_tokens_details?.cache_write_tokens ?? 0,
      ...(typeof u.cost === 'number' ? { costUsd: u.cost } : {}),
    },
    servedBy,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds, 30) * 1000;
  return Math.min(500 * 2 ** attempt, 8000);
}

export async function createCompletion(
  config: OpenRouterConfig,
  body: ReturnType<typeof buildOpenRouterRequest>,
  signal?: AbortSignal,
): Promise<Completion> {
  const doFetch = config.fetch ?? fetch;
  const url = `${(config.baseURL ?? OPENROUTER_BASE_URL).replace(/\/$/, '')}/chat/completions`;
  const maxRetries = config.maxRetries ?? 2;

  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(config.timeoutMs ?? 60_000);
    let res: Response;
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.apiKey}`,
          'content-type': 'application/json',
          'x-title': 'Calorie AI',
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      if (timeout.aborted) throw new OpenRouterError('The request timed out.', 408);
      throw err;
    }

    if (res.ok) return (await res.json()) as Completion;

    let message = `OpenRouter returned ${res.status}.`;
    try {
      const data = (await res.json()) as Completion;
      if (data.error?.message) message = data.error.message;
    } catch {
      // Not JSON; keep the status line.
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < maxRetries) {
      await sleep(retryDelayMs(attempt, res.headers.get('retry-after')));
      continue;
    }
    throw new OpenRouterError(message, res.status);
  }
}

export async function analyzeWithOpenRouter(
  config: OpenRouterConfig,
  input: MealInput,
  opts: OpenRouterOptions,
  makeId: () => string,
  signal?: AbortSignal,
): Promise<AnalyzeOutcome> {
  const started = Date.now();
  const completion = await createCompletion(config, buildOpenRouterRequest(input, opts), signal);
  const latencyMs = Date.now() - started;
  const { result, usage, servedBy } = readCompletion(completion, opts.model, makeId);
  return { result, usage, latencyMs, servedBy };
}
