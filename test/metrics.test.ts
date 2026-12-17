import { describe, expect, it } from 'vitest';

import { biasBySize, bootstrap, calorieStats, correlation, fieldStats, meanBaselineRows, mulberry32, quantile, type Row } from '../eval/metrics';
import { requestCost } from '../eval/pricing';

const row = (id: string, trueKcal: number, estKcal: number): Row => ({
  dishId: id,
  truth: { kcal: trueKcal, massG: trueKcal, fatG: 10, carbsG: 20, proteinG: 30 },
  predicted: { kcal: estKcal, massG: estKcal, fatG: 12, carbsG: 18, proteinG: 30 },
});

describe('accuracy metrics', () => {
  const rows = [row('a', 100, 120), row('b', 200, 150), row('c', 300, 330), row('d', 10, 40)];

  it('computes MAE as a percent of the mean, as the Nutrition5k paper does', () => {
    const s = fieldStats(rows, 'kcal');
    expect(s.mae).toBeCloseTo((20 + 50 + 30 + 30) / 4);
    expect(s.maePct).toBeCloseTo((100 * 32.5) / 152.5);
    expect(s.biasPct).toBeCloseTo((100 * ((20 - 50 + 30 + 30) / 4)) / 152.5);
  });

  it('leaves tiny dishes out of per-dish percent errors', () => {
    const s = calorieStats(rows);
    expect(s.n).toBe(4);
    // a: 20%, b: 25%, c: 10%; d (10 kcal) is left out
    expect(s.medianAbsPctError).toBeCloseTo(20);
    expect(s.within20Pct).toBeCloseTo((100 * 2) / 3);
    expect(s.within30Pct).toBeCloseTo(100);
  });

  it('scores the guess-the-mean baseline', () => {
    const base = meanBaselineRows(rows, { kcal: 150, massG: 150, fatG: 10, carbsG: 20, proteinG: 30 });
    expect(fieldStats(base, 'kcal').mae).toBeCloseTo((50 + 50 + 150 + 140) / 4);
  });

  it('splits signed error by dish size', () => {
    const bands = biasBySize(rows);
    expect(bands.map((b) => b.n)).toEqual([2, 2, 0]);
    expect(bands[0].biasPct).toBeCloseTo((100 * ((20 + 30) / 2)) / 55);
  });

  it('gives a stable bootstrap interval around the estimate', () => {
    const many = Array.from({ length: 200 }, (_, i) => row(`d${i}`, 100 + i, 100 + i + (i % 2 ? 20 : -20)));
    const [lo, hi] = bootstrap(many, (s) => fieldStats(s, 'kcal').mae, 500);
    expect(lo).toBeCloseTo(20);
    expect(hi).toBeCloseTo(20);
    expect(bootstrap(rows, (s) => fieldStats(s, 'kcal').maePct, 200)).toEqual(bootstrap(rows, (s) => fieldStats(s, 'kcal').maePct, 200));
  });

  it('has working helpers', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    const r = mulberry32(1);
    const x = r();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(1);
    expect(correlation(rows)).toBeGreaterThan(0.8);
  });
});

describe('pricing', () => {
  it('prices a request at the live rate', () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(requestCost('claude-opus-5-5', usage)).toBeCloseTo(4 + 2);
    expect(requestCost('claude-haiku-5-5', usage)).toBeCloseTo(0.1 + 0.05);
    expect(requestCost('unknown-model', usage)).toBeNull();
  });
});
