import { describe, expect, it } from 'vitest';

import { applySecondOpinion, blendedKcal } from '../src/core/blend';
import { sumItems } from '../src/core/nutrition';
import type { FoodItem } from '../src/core/types';

const item = (name: string, grams: number, kcal: number): FoodItem => ({
  id: name,
  name,
  grams,
  per100g: { kcal, protein: 10, carbs: 10, fat: 5 },
  confidence: 'medium',
});

describe('blendedKcal', () => {
  it('is the geometric mean of the two totals', () => {
    expect(blendedKcal(400, 900)).toBe(600);
    expect(blendedKcal(500, 500)).toBe(500);
  });

  it('keeps the first total when either side is missing', () => {
    expect(blendedKcal(400, 0)).toBe(400);
    expect(blendedKcal(0, 300)).toBe(0);
    expect(blendedKcal(400, Number.NaN)).toBe(400);
  });
});

describe('applySecondOpinion', () => {
  const first = [item('rice', 200, 130), item('chicken', 100, 165)];

  it('scales every portion by the same factor to reach the blended total', () => {
    const out = applySecondOpinion(first, 1000);
    const target = Math.sqrt(425 * 1000);
    expect(sumItems(out).kcal).toBeCloseTo(target, -1);
    expect(out[0].grams / out[1].grams).toBeCloseTo(2, 1);
    expect(out.map((i) => i.name)).toEqual(['rice', 'chicken']);
    expect(out[0].per100g).toEqual(first[0].per100g);
  });

  it('leaves the items alone when the second total agrees or is unusable', () => {
    expect(applySecondOpinion(first, 425)).toBe(first);
    expect(applySecondOpinion(first, 0)).toBe(first);
    expect(applySecondOpinion([], 500)).toEqual([]);
  });

  it('never rounds a portion down to nothing', () => {
    const out = applySecondOpinion([item('oil', 1, 884), item('salad', 300, 20)], 40);
    expect(out[0].grams).toBeGreaterThanOrEqual(1);
  });
});
