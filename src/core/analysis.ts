import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { atwaterKcal } from './nutrition';
import type { AnalysisResult, FoodItem } from './types';

/**
 * What the model must return. Nutrition is per 100 g and the portion is in grams, so the
 * app does the multiplication and a portion edit rescales everything without another call.
 */
export const ModelItemSchema = z.object({
  name: z.string().describe('Short name of the food as prepared, e.g. "grilled chicken thigh"'),
  grams: z.number().describe('Estimated edible weight on the plate, in grams'),
  kcal_per_100g: z.number(),
  protein_g_per_100g: z.number(),
  carbs_g_per_100g: z.number(),
  fat_g_per_100g: z.number(),
  confidence: z.enum(['low', 'medium', 'high']).describe('How sure you are about this item and its portion'),
});

export const ModelAnalysisSchema = z.object({
  is_food: z.boolean().describe('False when the input shows or describes no food or drink'),
  title: z.string().describe('Two to five word name for the whole meal'),
  items: z.array(ModelItemSchema),
  notes: z.string().describe('One short sentence on the main assumption, such as cooking oil or a hidden portion'),
});

export type ModelAnalysis = z.infer<typeof ModelAnalysisSchema>;

export const SYSTEM_PROMPT = `You estimate the nutrition of meals for a calorie tracking app.

For each distinct food or drink, give:
- a short name for the food as prepared (cooked, fried, raw, with skin...);
- the edible weight on the plate in grams;
- calories, protein, carbohydrate and fat per 100 g of that food as prepared, using values typical of USDA FoodData Central;
- your confidence in the item and its portion.

Estimating portions from a photo:
- Use objects of known size for scale: a dinner plate is about 26 cm across, a side plate about 18 cm, a fork about 19 cm long, a can 12 cm tall.
- Think about depth as well as area. A heap of rice or pasta is heavier than it looks from above.
- Count discrete items (eggs, slices, nuggets, dumplings) when you can.
- Include cooking oil, butter, dressings and sauces when you can see them or the dish almost always has them. List them as their own items.
- Leave out plates, packaging, garnish you would not eat, and bones.

Estimating from a description:
- Use the amounts given. When none are given, assume one standard serving.

Per-100 g values must be internally consistent: calories should be close to 4 x protein + 4 x carbohydrate + 9 x fat, and protein + carbohydrate + fat cannot exceed 100 g.

If there is no food or drink, set is_food to false and return no items.`;

export type MealInput =
  | { kind: 'photo'; imageBase64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; hint?: string }
  | { kind: 'text'; text: string };

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export type AnalysisOptions = {
  model: string;
  effort: Effort;
  maxTokens?: number;
};

/**
 * The model the app uses unless ANALYZE_MODEL says otherwise. Chosen by the accuracy test
 * (eval/RESULTS.md): the most accurate of the full 507-dish runs, at $0.0015 a photo.
 */
export const DEFAULT_MODEL = 'google/gemini-3.1-flash-lite';
export const DEFAULT_EFFORT: Effort = 'medium';

/**
 * The second model asked about each photo once the first answer is on screen. Its total is
 * blended with the first (src/core/blend.ts). Picked on training dishes, then measured once on
 * the test dishes: Qwen alone was no better than Flash Lite, but the blend of the two was.
 * It is slow (median 22 s), which is why the first answer is shown before it arrives.
 */
export const CHECK_MODEL = 'qwen/qwen3.8-flash';
export const CHECK_EFFORT: Effort = 'low';

/**
 * The effort sent when ANALYZE_EFFORT is not set: medium for the default model and for Claude
 * models, which is how the accuracy test measured them. Other models get their own default
 * unless ANALYZE_EFFORT is set; the test's results name the effort each model was run at.
 */
export function defaultEffort(model: string): Effort | undefined {
  if (model === DEFAULT_MODEL || model.startsWith('claude-') || model.startsWith('anthropic/')) return DEFAULT_EFFORT;
  return undefined;
}

/** JSON Schema for structured outputs, built from the zod schema so the two can't drift apart. */
export const OUTPUT_JSON_SCHEMA = zodOutputFormat(ModelAnalysisSchema).schema;

/** The words that go with the photo or the description. Shared by every model provider. */
export function promptText(input: MealInput): string {
  if (input.kind === 'photo') {
    const hint = input.hint?.trim();
    return hint
      ? `Estimate the nutrition of this meal. The person added: "${hint}"`
      : 'Estimate the nutrition of this meal.';
  }
  return `Estimate the nutrition of this meal: "${input.text.trim()}"`;
}

export function userContent(input: MealInput) {
  if (input.kind === 'photo') {
    return [
      {
        type: 'image' as const,
        source: { type: 'base64' as const, media_type: input.mediaType, data: input.imageBase64 },
      },
      { type: 'text' as const, text: promptText(input) },
    ];
  }
  return [{ type: 'text' as const, text: promptText(input) }];
}

/**
 * Request body for POST /v1/messages. The same body is used by the app's server and by the
 * accuracy test, so the test measures exactly what ships.
 */
export function buildRequest(input: MealInput, opts: AnalysisOptions) {
  return {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 16000,
    system: SYSTEM_PROMPT,
    output_config: {
      effort: opts.effort,
      format: { type: 'json_schema' as const, schema: OUTPUT_JSON_SCHEMA },
    },
    messages: [{ role: 'user' as const, content: userContent(input) }],
  };
}

export type CheckLimits = {
  maxGramsPerItem: number;
  maxKcalPer100g: number;
  /** Allowed gap between stated calories and calories from macros, as a share. */
  atwaterTolerance: number;
};

export const CHECK_LIMITS: CheckLimits = {
  maxGramsPerItem: 2500,
  maxKcalPer100g: 900,
  atwaterTolerance: 0.3,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number) => (Number.isFinite(v) ? v : 0);

/**
 * Turns the model's answer into items the app can trust: non-negative numbers, macros that fit
 * in 100 g, calories that agree with the macros. Every fix is reported back as a warning.
 */
export function checkAnalysis(
  raw: ModelAnalysis,
  makeId: () => string,
  limits: CheckLimits = CHECK_LIMITS,
): { items: FoodItem[]; warnings: string[] } {
  const warnings: string[] = [];
  const items: FoodItem[] = [];

  for (const it of raw.items) {
    const name = it.name.trim() || 'Food';
    let grams = finite(it.grams);
    if (grams <= 0) {
      warnings.push(`Dropped "${name}": no portion size.`);
      continue;
    }
    if (grams > limits.maxGramsPerItem) {
      warnings.push(`Capped "${name}" at ${limits.maxGramsPerItem} g.`);
      grams = limits.maxGramsPerItem;
    }

    let protein = clamp(finite(it.protein_g_per_100g), 0, 100);
    let carbs = clamp(finite(it.carbs_g_per_100g), 0, 100);
    let fat = clamp(finite(it.fat_g_per_100g), 0, 100);
    const macroSum = protein + carbs + fat;
    if (macroSum > 100) {
      const k = 100 / macroSum;
      protein *= k;
      carbs *= k;
      fat *= k;
      warnings.push(`Scaled "${name}" macros down to fit in 100 g.`);
    }

    let kcal = clamp(finite(it.kcal_per_100g), 0, limits.maxKcalPer100g);
    const fromMacros = atwaterKcal({ protein, carbs, fat });
    const gap = Math.abs(kcal - fromMacros) / Math.max(kcal, fromMacros, 1);
    // Small absolute gaps (diet soda, water, broth) are not worth flagging.
    if (gap > limits.atwaterTolerance && Math.abs(kcal - fromMacros) > 20) {
      warnings.push(
        `"${name}": stated ${Math.round(kcal)} kcal per 100 g but the macros give ${Math.round(fromMacros)}; used the macros.`,
      );
      kcal = fromMacros;
    }

    items.push({
      id: makeId(),
      name,
      grams: Math.round(grams),
      per100g: { kcal, protein, carbs, fat },
      confidence: it.confidence,
    });
  }

  return { items, warnings };
}

/** Pulls the JSON text out of a Messages API response and validates it. */
export function parseModelText(text: string): ModelAnalysis {
  const data: unknown = JSON.parse(text);
  return ModelAnalysisSchema.parse(data);
}

export function toResult(raw: ModelAnalysis, model: string, makeId: () => string): AnalysisResult {
  const { items, warnings } = raw.is_food ? checkAnalysis(raw, makeId) : { items: [], warnings: [] };
  return {
    isFood: raw.is_food && items.length > 0,
    title: raw.title.trim() || 'Meal',
    items,
    notes: raw.notes.trim(),
    warnings,
    model,
  };
}
