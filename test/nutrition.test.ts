import { describe, expect, it } from 'vitest';

import { atwaterKcal, itemNutrients, macroSplit, rounded, sumItems, totalGrams } from '../src/core/nutrition';

const rice = { grams: 150, per100g: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 } };
const chicken = { grams: 120, per100g: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 } };

describe('nutrition', () => {
  it('scales per-100 g values to the portion', () => {
    const n = itemNutrients(rice);
    expect(n.kcal).toBeCloseTo(195, 10);
    expect(n.protein).toBeCloseTo(4.05, 10);
    expect(n.carbs).toBeCloseTo(42, 10);
    expect(n.fat).toBeCloseTo(0.45, 10);
  });

  it('sums a plate', () => {
    const total = rounded(sumItems([rice, chicken]));
    expect(total).toEqual({ kcal: 393, protein: 41, carbs: 42, fat: 4.8 });
    expect(totalGrams([rice, chicken])).toBe(270);
  });

  it('returns zero for an empty plate', () => {
    expect(sumItems([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  });

  it('computes Atwater energy', () => {
    expect(atwaterKcal({ protein: 10, carbs: 20, fat: 5 })).toBe(165);
  });

  it('splits energy by macro and the shares add to one', () => {
    const split = macroSplit({ kcal: 0, protein: 25, carbs: 50, fat: 20 });
    expect(split.protein + split.carbs + split.fat).toBeCloseTo(1, 10);
    expect(split.fat).toBeCloseTo(180 / 480, 10);
    expect(macroSplit({ kcal: 0, protein: 0, carbs: 0, fat: 0 })).toEqual({ protein: 0, carbs: 0, fat: 0 });
  });

  it('rounds small macros to one decimal place and large ones to whole grams', () => {
    expect(rounded({ kcal: 99.6, protein: 4.26, carbs: 12.4, fat: 0.04 })).toEqual({
      kcal: 100,
      protein: 4.3,
      carbs: 12,
      fat: 0,
    });
  });
});
