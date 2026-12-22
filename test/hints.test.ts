import { describe, expect, it } from 'vitest';

import { parsePlateGrams, plateWeightHint, PLATE_GRAMS } from '../src/core/hints';

describe('plateWeightHint', () => {
  it('is the sentence the accuracy test sent', () => {
    expect(plateWeightHint(416)).toBe('The person weighed everything on the plate: 416 g in total.');
    expect(plateWeightHint(415.6)).toBe('The person weighed everything on the plate: 416 g in total.');
  });
});

describe('parsePlateGrams', () => {
  it('reads whole grams in range', () => {
    expect(parsePlateGrams(' 350 ')).toBe(350);
    expect(parsePlateGrams(String(PLATE_GRAMS.max))).toBe(PLATE_GRAMS.max);
  });

  it('ignores anything else', () => {
    for (const t of ['', '0', '5', '12.5', '350g', '-200', String(PLATE_GRAMS.max + 1)]) expect(parsePlateGrams(t)).toBeUndefined();
  });
});
