import { describe, expect, it } from 'vitest';

import { type Answer, type CorrectionModel, correctionFactor, correctionFeatures, FEATURE_NAMES, foodGroup, itemsAnswer } from '../src/core/correct';

const plate = (grams = 200): Answer => ({
  foods: [
    { name: 'grilled chicken breast', grams, kcal: 1.65 * grams },
    { name: 'white rice', grams: 150, kcal: 195 },
  ],
  protein: 60,
  carbs: 42,
  fat: 8,
});

const at = (name: string) => {
  const i = FEATURE_NAMES.indexOf(name);
  expect(i).toBeGreaterThanOrEqual(0);
  return i;
};

describe('foodGroup', () => {
  it.each([
    ['grilled chicken breast', 'protein'],
    ['white rice', 'starch'],
    ['green beans', 'veg'],
    ['ranch dressing', 'oil'],
    ['cheese pizza', 'dairy'],
    ['Cherry tomatoes', 'veg'],
    ['something unheard of', 'veg'],
  ])('puts %s in %s', (name, group) => {
    expect(foodGroup(name)).toBe(group);
  });
});

describe('correctionFeatures', () => {
  it('gives one finite number per name, even for empty answers', () => {
    const empty: Answer = { foods: [], protein: 0, carbs: 0, fat: 0 };
    for (const pair of [[plate(), plate(300)], [empty, plate()], [empty, empty]] as const) {
      const x = correctionFeatures(pair[0], pair[1]);
      expect(x).toHaveLength(FEATURE_NAMES.length);
      expect(x.every(Number.isFinite)).toBe(true);
    }
  });

  it('has no gap when both answers are the same', () => {
    const x = correctionFeatures(plate(), plate());
    for (const gap of ['kcal_gap', 'grams_gap', 'density_gap', 'fat_share_gap', 'foods_gap', 'oil_gap']) expect(x[at(gap)]).toBe(0);
  });
});

describe('correctionFactor', () => {
  const flat: CorrectionModel = { portion: { first: 1.2, blend: 1.3 }, limit: 2, trees: [] };

  it('applies the portion part to phone photos only', () => {
    expect(correctionFactor(plate(), plate(), flat)).toBeCloseTo(1.3);
    expect(correctionFactor(plate(), plate(), flat, 'rig')).toBe(1);
  });

  it("uses the first model's own portion factor when the second has no answer", () => {
    expect(correctionFactor(plate(), null, flat)).toBeCloseTo(1.2);
  });

  it('walks each tree and adds up the leaves', () => {
    const grams = at('grams_gap');
    const model: CorrectionModel = { portion: { first: 1, blend: 1 }, limit: 2, trees: [[grams, 0, -0.1, [grams, 0.2, 0.05, 0.2]], -0.05] };
    expect(correctionFactor(plate(200), plate(200), model)).toBeCloseTo(Math.exp(-0.15)); // at the threshold goes down the first branch
    expect(correctionFactor(plate(250), plate(200), model)).toBeCloseTo(Math.exp(0));
    expect(correctionFactor(plate(500), plate(200), model)).toBeCloseTo(Math.exp(0.15));
  });

  it('never moves an estimate past the limit', () => {
    expect(correctionFactor(plate(), plate(), { portion: { first: 5, blend: 5 }, limit: 2, trees: [] })).toBeCloseTo(2);
    expect(correctionFactor(plate(), plate(), { portion: { first: 1, blend: 1 }, limit: 2, trees: [-9] })).toBeCloseTo(0.5);
  });
});

describe('itemsAnswer', () => {
  it('turns the app\'s foods into totals', () => {
    const a = itemsAnswer([{ id: '1', name: 'rice', grams: 200, per100g: { kcal: 130, protein: 3, carbs: 28, fat: 0.5 }, confidence: 'high' }]);
    expect(a).toEqual({ foods: [{ name: 'rice', grams: 200, kcal: 260 }], protein: 6, carbs: 56, fat: 1 });
  });
});
