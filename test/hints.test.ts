import { describe, expect, it } from 'vitest';

import { composeHint, parsePlateGrams, plateWeightHint, PLATE_GRAMS } from '../src/core/hints';
import { MAX_HINT, MAX_HINT_SENT } from '../src/lib/limits';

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

describe('composeHint', () => {
  it('puts the weight first and the typed text after it', () => {
    expect(composeHint(300, ' cooked in butter ')).toBe('The person weighed everything on the plate: 300 g in total. cooked in butter');
    expect(composeHint(300, '')).toBe(plateWeightHint(300));
    expect(composeHint(undefined, 'no sauce')).toBe('no sauce');
    expect(composeHint(undefined, '   ')).toBeUndefined();
  });

  it('fits what the server accepts even with a full text field', () => {
    expect(composeHint(PLATE_GRAMS.max, 'x'.repeat(MAX_HINT))!.length).toBeLessThanOrEqual(MAX_HINT_SENT);
  });
});
