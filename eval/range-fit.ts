/** Fits the likely-range factors in src/core/range.ts from the saved per-dish results. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { Knot, RangeKind } from '../src/core/range';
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

export const SOURCES: Record<RangeKind, string> = {
  photo: 'google_gemini-3.1-flash-lite-medium',
  weighed: 'improve/told-weight-google_gemini-3.1-flash-lite',
};
