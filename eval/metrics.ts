/**
 * Accuracy metrics for the Nutrition5k test. MAE and "MAE as a percent of the mean" follow
 * Table 3 of Thames et al. (CVPR 2021), so the numbers line up with the paper's.
 */

export const FIELDS = ['kcal', 'massG', 'fatG', 'carbsG', 'proteinG'] as const;
export type Field = (typeof FIELDS)[number];
export type Totals = Record<Field, number>;

export type Row = {
  dishId: string;
  truth: Totals;
  predicted: Totals;
};

export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export function quantile(xs: readonly number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export const median = (xs: readonly number[]) => quantile(xs, 0.5);

export type FieldStats = {
  mae: number;
  /** MAE divided by the mean true value, as a percent (the paper's definition). */
  maePct: number;
  /** Mean of predicted minus true, divided by the mean true value, as a percent. */
  biasPct: number;
};

export function fieldStats(rows: readonly Row[], field: Field): FieldStats {
  const truth = rows.map((r) => r.truth[field]);
  const err = rows.map((r) => r.predicted[field] - r.truth[field]);
  const meanTruth = mean(truth);
  const mae = mean(err.map(Math.abs));
  return { mae, maePct: (100 * mae) / meanTruth, biasPct: (100 * mean(err)) / meanTruth };
}

/** Dishes under this many calories are left out of per-dish percent errors, which blow up near zero. */
export const MIN_KCAL_FOR_PERCENT = 20;

export type CalorieStats = FieldStats & {
  n: number;
  medianAbsPctError: number;
  within20Pct: number;
  within30Pct: number;
};

export function calorieStats(rows: readonly Row[]): CalorieStats {
  const base = fieldStats(rows, 'kcal');
  const pct = rows
    .filter((r) => r.truth.kcal >= MIN_KCAL_FOR_PERCENT)
    .map((r) => (100 * Math.abs(r.predicted.kcal - r.truth.kcal)) / r.truth.kcal);
  return {
    ...base,
    n: rows.length,
    medianAbsPctError: median(pct),
    within20Pct: (100 * pct.filter((p) => p <= 20).length) / pct.length,
    within30Pct: (100 * pct.filter((p) => p <= 30).length) / pct.length,
  };
}

/** Small seeded generator so bootstrap intervals are the same on every run. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 95% percentile bootstrap interval for a statistic of the rows. */
export function bootstrap(
  rows: readonly Row[],
  stat: (sample: Row[]) => number,
  resamples = 2000,
  seed = 5006,
): [number, number] {
  const rand = mulberry32(seed);
  const values: number[] = [];
  for (let b = 0; b < resamples; b++) {
    const sample: Row[] = [];
    for (let i = 0; i < rows.length; i++) sample.push(rows[Math.floor(rand() * rows.length)]);
    values.push(stat(sample));
  }
  return [quantile(values, 0.025), quantile(values, 0.975)];
}

/** The paper's baseline: always guess the training set's mean for every field. */
export function meanBaselineRows(rows: readonly Row[], trainMeans: Totals): Row[] {
  return rows.map((r) => ({ ...r, predicted: { ...trainMeans } }));
}

export type SizeBand = { label: string; min: number; max: number };

export const SIZE_BANDS: SizeBand[] = [
  { label: 'Under 150 calories', min: 0, max: 150 },
  { label: '150 to 400 calories', min: 150, max: 400 },
  { label: 'Over 400 calories', min: 400, max: Infinity },
];

/** Signed error by dish size: shows whether the model pulls toward a "typical" plate. */
export function biasBySize(rows: readonly Row[]) {
  return SIZE_BANDS.map((band) => {
    const inBand = rows.filter((r) => r.truth.kcal >= band.min && r.truth.kcal < band.max);
    const s = inBand.length ? fieldStats(inBand, 'kcal') : null;
    return {
      label: band.label,
      n: inBand.length,
      meanTruth: mean(inBand.map((r) => r.truth.kcal)),
      meanPredicted: mean(inBand.map((r) => r.predicted.kcal)),
      maePct: s?.maePct ?? NaN,
      biasPct: s?.biasPct ?? NaN,
    };
  });
}

/** Pearson correlation between estimated and true calories. */
export function correlation(rows: readonly Row[], field: Field = 'kcal'): number {
  const x = rows.map((r) => r.predicted[field]);
  const y = rows.map((r) => r.truth[field]);
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}
