import { describe, expect, it } from 'vitest';

import { type Answer, correctionFeatures, FEATURE_NAMES, foodGroup } from '../eval/features';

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
