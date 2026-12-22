import { describe, expect, it } from 'vitest';

import { blendedKcal, photoEstimate } from '../src/core/blend';
import type { CorrectionModel } from '../src/core/correct';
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

describe('photoEstimate', () => {
  const first = [item('rice', 200, 130), item('chicken', 100, 165)]; // 425 kcal
  const second = [item('rice', 400, 130), item('chicken', 200, 165)]; // 850 kcal
  const none: CorrectionModel = { portion: { first: 1, blend: 1 }, limit: 2, trees: [] };
  const phone: CorrectionModel = { portion: { first: 1.2, blend: 1.3 }, limit: 2, trees: [] };

  it('scales every portion by the same factor to reach the blended total', () => {
    const out = photoEstimate(first, second, none);
    expect(sumItems(out).kcal).toBeCloseTo(Math.sqrt(425 * 850), -1);
    expect(out[0].grams / out[1].grams).toBeCloseTo(2, 1);
    expect(out.map((i) => i.name)).toEqual(['rice', 'chicken']);
    expect(out[0].per100g).toEqual(first[0].per100g);
  });

  it('corrects the blend, and the first answer while it stands alone', () => {
    expect(sumItems(photoEstimate(first, second, phone)).kcal).toBeCloseTo(1.3 * Math.sqrt(425 * 850), -1);
    expect(sumItems(photoEstimate(first, null, phone)).kcal).toBeCloseTo(1.2 * 425, -1);
    expect(photoEstimate(first, [], phone)).toEqual(photoEstimate(first, null, phone));
    expect(photoEstimate(first, null, phone, 'rig')).toEqual(first);
  });

  it('leaves an answer without calories alone and never rounds a portion down to nothing', () => {
    expect(photoEstimate([], second, phone)).toEqual([]);
    expect(photoEstimate([item('water', 300, 0)], second, phone)[0].grams).toBe(300);
    const out = photoEstimate([item('oil', 1, 884), item('salad', 300, 20)], [item('salad', 100, 20)], none);
    expect(out[0].grams).toBeGreaterThanOrEqual(1);
  });
});
