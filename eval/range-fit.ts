/** Fits the likely-range factors in src/core/range.ts from the saved per-dish results. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { weighedEstimate } from '../src/core/blend';
import { sumItems } from '../src/core/nutrition';
import type { Knot, RangeKind } from '../src/core/range';
import type { FoodItem } from '../src/core/types';
import { median, quantile, type Totals } from './metrics';

const RESULTS = path.resolve('eval/results');

export const LEVEL = 0.8;
/** Estimates are split here, in kcal, and each band gives one knot at its median estimate. */
export const BANDS = [150, 400];

export type Pair = { id: string; est: number; truth: number };

const round = (n: number, places: number) => Number(n.toFixed(places));

export function fitKnots(pairs: readonly Pair[]): [Knot, Knot, Knot] {
  const band = (est: number) => BANDS.filter((b) => est >= b).length;
  const tail = (1 - LEVEL) / 2;
  return [0, 1, 2].map((b) => {
    const inBand = pairs.filter((p) => band(p.est) === b);
    const ratios = inBand.map((p) => p.truth / p.est);
    return {
      kcal: Math.round(median(inBand.map((p) => p.est))),
      low: round(quantile(ratios, tail), 2),
      high: round(quantile(ratios, 1 - tail), 2),
    };
  }) as [Knot, Knot, Knot];
}

export async function loadPairs(file: string): Promise<Pair[]> {
  const text = await readFile(path.join(RESULTS, `${file}.jsonl`), 'utf8');
  type Line = { dishId: string; ok: boolean; truth: Totals; predicted: Totals | null };
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Line)
    .filter((l) => l.ok && l.predicted && l.predicted.kcal > 0)
    .map((l) => ({ id: l.dishId, est: l.predicted!.kcal, truth: l.truth.kcal }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const FIRST = 'google_gemini-3.1-flash-lite-medium';
export const SECOND = 'photo/test/app-qwen_qwen3.8-flash-low-s2';

/** Both models' saved answers with each dish's portions scaled to its real weight, as the app does. */
async function loadWeighed(): Promise<Pair[]> {
  type Line = { dishId: string; ok: boolean; truth: Totals; items: { name: string; grams: number; kcal: number }[] };
  const read = async (file: string) => {
    const text = await readFile(path.join(RESULTS, `${file}.jsonl`), 'utf8');
    return text.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line).filter((l) => l.ok);
  };
  const foods = (l: Line): FoodItem[] =>
    l.items.map((i, n) => ({ id: String(n), name: i.name, grams: i.grams, confidence: 'medium', per100g: { kcal: i.grams > 0 ? (100 * i.kcal) / i.grams : 0, protein: 0, carbs: 0, fat: 0 } }));
  const second = new Map((await read(SECOND)).map((l) => [l.dishId, foods(l)]));
  return (await read(FIRST))
    .map((l) => ({ id: l.dishId, est: sumItems(weighedEstimate(foods(l), second.get(l.dishId) ?? null, l.truth.massG)).kcal, truth: l.truth.kcal }))
    .filter((p) => p.est > 0)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The phone range is fitted by eval/correction.py. */
export const PAIRS: Record<Exclude<RangeKind, 'phone'>, () => Promise<Pair[]>> = { overhead: () => loadPairs(FIRST), weighed: loadWeighed };
