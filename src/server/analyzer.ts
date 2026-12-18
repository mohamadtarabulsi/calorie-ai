import Anthropic from '@anthropic-ai/sdk';

import { DEFAULT_EFFORT, type Effort, type MealInput } from '../core/analysis';
import { analyzeMeal, type AnalyzeOutcome } from './analyze';
import { analyzeWithOpenRouter } from './openrouter';

export type Provider = 'anthropic' | 'openrouter';

/** "claude-haiku-5-5" -> "anthropic/claude-haiku-5.5", the id OpenRouter uses for the same model. */
export function toOpenRouterId(model: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(model);
  return m ? `anthropic/claude-${m[1]}-${m[2]}${m[3] ? `.${m[3]}` : ''}` : model;
}

/**
 * Which API serves a model id:
 * - an id with a slash ("google/gemini-3.1-flash-lite") goes to OpenRouter;
 * - a Claude id goes to the Claude API when ANTHROPIC_API_KEY is set, else to OpenRouter.
 * Returns null when no key can serve it.
 */
export function resolveModel(
  model: string,
  keys: { anthropic?: string; openrouter?: string },
): { provider: Provider; model: string } | null {
  if (model.includes('/')) return keys.openrouter ? { provider: 'openrouter', model } : null;
  if (keys.anthropic) return { provider: 'anthropic', model };
  if (keys.openrouter) return { provider: 'openrouter', model: toOpenRouterId(model) };
  return null;
}

export type AnalyzerConfig = {
  model: string;
  /** For Claude ids the app's default applies when this is left out; other models use their own. */
  effort?: Effort;
  anthropicKey?: string;
  openrouterKey?: string;
  openrouterBaseURL?: string;
  timeoutMs: number;
  maxRetries: number;
  makeId: () => string;
};

export type Analyzer = {
  provider: Provider;
  model: string;
  effort: Effort | undefined;
  analyze: (input: MealInput, signal?: AbortSignal) => Promise<AnalyzeOutcome>;
};

export function createAnalyzer(config: AnalyzerConfig): Analyzer | null {
  const target = resolveModel(config.model, { anthropic: config.anthropicKey, openrouter: config.openrouterKey });
  if (!target) return null;
  const isClaude = config.model.startsWith('claude-');
  const effort = config.effort ?? (isClaude ? DEFAULT_EFFORT : undefined);

  if (target.provider === 'anthropic') {
    const client = new Anthropic({ apiKey: config.anthropicKey, maxRetries: config.maxRetries });
    return {
      provider: 'anthropic',
      model: target.model,
      effort,
      analyze: (input, signal) =>
        analyzeMeal(client, input, { model: target.model, effort: effort ?? DEFAULT_EFFORT }, config.makeId, {
          timeout: config.timeoutMs,
          signal,
        }),
    };
  }

  const openrouter = {
    apiKey: config.openrouterKey!,
    baseURL: config.openrouterBaseURL,
    maxRetries: config.maxRetries,
    timeoutMs: config.timeoutMs,
  };
  return {
    provider: 'openrouter',
    model: target.model,
    effort,
    analyze: (input, signal) => analyzeWithOpenRouter(openrouter, input, { model: target.model, effort }, config.makeId, signal),
  };
}

/** Reads the analyzer settings from environment variables (see the README's deploy table). */
export function analyzerFromEnv(
  env: Record<string, string | undefined>,
  defaults: { model: string; timeoutMs: number; maxRetries: number; makeId: () => string },
): Analyzer | null {
  return createAnalyzer({
    model: env.ANALYZE_MODEL || defaults.model,
    effort: (env.ANALYZE_EFFORT as Effort | undefined) || undefined,
    anthropicKey: env.ANTHROPIC_API_KEY || undefined,
    openrouterKey: env.OPENROUTER_API_KEY || undefined,
    openrouterBaseURL: env.OPENROUTER_BASE_URL || undefined,
    timeoutMs: defaults.timeoutMs,
    maxRetries: defaults.maxRetries,
    makeId: defaults.makeId,
  });
}
