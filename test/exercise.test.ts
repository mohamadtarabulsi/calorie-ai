import { describe, expect, it } from 'vitest';

import { ACTIVITIES, exerciseKcal, findActivity } from '../src/core/exercise';

describe('exercise', () => {
  it('counts only the burn above resting', () => {
    // (8.3 - 1) * 70 kg * 0.5 h = 255.5
    expect(exerciseKcal(8.3, 70, 30)).toBe(256);
  });

  it('returns zero for nonsense input', () => {
    expect(exerciseKcal(1, 70, 30)).toBe(0);
    expect(exerciseKcal(5, 0, 30)).toBe(0);
    expect(exerciseKcal(5, 70, -5)).toBe(0);
  });

  it('has unique activity ids', () => {
    expect(new Set(ACTIVITIES.map((a) => a.id)).size).toBe(ACTIVITIES.length);
    expect(findActivity('yoga')?.met).toBe(2.3);
    expect(ACTIVITIES.every((a) => /^\d{5}$/.test(a.code))).toBe(true);
    expect(findActivity('nope')).toBeUndefined();
  });
});
