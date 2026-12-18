import Anthropic from '@anthropic-ai/sdk';

import { buildRequest, parseModelText, toResult, type AnalysisOptions, type MealInput } from '../core/analysis';
import type { AnalysisResult } from '../core/types';

/** Models that accept the server-side refusal fallback. Claude Haiku 5.5 does not. */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-opus-5', 'claude-fable-5-2', 'claude-fable-5-1']);

export class AnalysisError extends Error {
  constructor(
    message: string,
    readonly code: 'refusal' | 'truncated' | 'bad_output',
  ) {
    super(message);
    this.name = 'AnalysisError';
  }
}

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Dollars charged, when the provider reports it (OpenRouter does; the Claude API does not). */
  costUsd?: number;
};

export type AnalyzeOutcome = {
  result: AnalysisResult;
  usage: Usage;
  latencyMs: number;
  /** The model that wrote the answer: differs from the requested one only after a fallback. */
  servedBy: string;
};

type MessageLike = {
  model: string;
  stop_reason: string | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
};

/** Reads one Messages API response. Shared by the live endpoint and the batch accuracy test. */
export function readMessage(message: MessageLike, makeId: () => string): { result: AnalysisResult; usage: Usage } {
  if (message.stop_reason === 'refusal') {
    throw new AnalysisError('The model declined to analyze this input.', 'refusal');
  }
  if (message.stop_reason === 'max_tokens') {
    throw new AnalysisError('The answer was cut off before it finished.', 'truncated');
  }
  const text = message.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new AnalysisError('The answer had no text.', 'bad_output');

  let raw;
  try {
    raw = parseModelText(text);
  } catch {
    throw new AnalysisError('The answer did not match the expected format.', 'bad_output');
  }

  return {
    result: toResult(raw, message.model, makeId),
    usage: {
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
    },
  };
}

export async function analyzeMeal(
  client: Anthropic,
  input: MealInput,
  opts: AnalysisOptions,
  makeId: () => string,
  requestOptions?: { timeout?: number; maxRetries?: number; signal?: AbortSignal },
): Promise<AnalyzeOutcome> {
  const body = buildRequest(input, opts);
  const started = Date.now();

  const message: MessageLike = FALLBACK_MODELS.has(opts.model)
    ? await client.beta.messages.create(
        { ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' },
        requestOptions,
      )
    : await client.messages.create(body, requestOptions);

  const latencyMs = Date.now() - started;
  const { result, usage } = readMessage(message, makeId);
  return { result, usage, latencyMs, servedBy: message.model };
}
