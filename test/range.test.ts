import { describe, expect, it } from 'vitest';

import { fitKnots, loadPairs, SOURCES } from '../eval/range-fit';
import { likelyRange, RANGE_KNOTS, rangeFactors, type RangeKind } from '../src/core/range';

describe('likely range', () => {
  it.each(Object.keys(SOURCES) as RangeKind[])('ships the factors the saved %s results give', async (kind) => {
    expect(RANGE_KNOTS[kind]).toEqual(fitKnots(await loadPairs(SOURCES[kind])));
  });

  it('is flat outside the knots and moves smoothly between them', () => {
    const knots = [
      { kcal: 100, low: 0.4, high: 2 },
      { kcal: 400, low: 0.8, high: 1.4 },
    ];
    expect(rangeFactors(20, knots)).toEqual({ low: 0.4, high: 2 });
    expect(rangeFactors(900, knots)).toEqual({ low: 0.8, high: 1.4 });
    const mid = rangeFactors(200, knots); // halfway on a log scale
    expect(mid.low).toBeCloseTo(0.6);
    expect(mid.high).toBeCloseTo(1.7);
  });

  it('always holds the estimate and never shrinks as the estimate grows', () => {
    for (const kind of Object.keys(RANGE_KNOTS) as RangeKind[]) {
      let last = { low: 0, high: 0 };
      for (let kcal = 60; kcal <= 2000; kcal += 5) {
        const r = likelyRange(kcal, kind)!;
        expect(r.low).toBeLessThanOrEqual(kcal);
        expect(r.high).toBeGreaterThanOrEqual(kcal);
        expect(r.low).toBeGreaterThanOrEqual(last.low);
        expect(r.high).toBeGreaterThanOrEqual(last.high);
        last = r;
      }
    }
  });

  it('has nothing to say about an empty plate', () => {
    expect(likelyRange(0, 'photo')).toBeNull();
    expect(likelyRange(Number.NaN, 'photo')).toBeNull();
  });
});
