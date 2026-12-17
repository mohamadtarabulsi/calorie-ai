import { describe, expect, it } from 'vitest';

import {
  cmToFeetInches,
  dailyKcalTarget,
  feetInchesToCm,
  kgToLb,
  lbToKg,
  macroTargets,
  maintenanceKcal,
  restingKcal,
} from '../src/core/targets';
import type { Profile } from '../src/core/types';

const man: Profile = { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activity: 'moderate', goal: 'maintain', units: 'metric' };
const woman: Profile = { sex: 'female', age: 40, heightCm: 160, weightKg: 55, activity: 'sedentary', goal: 'lose', units: 'metric' };

describe('Mifflin-St Jeor', () => {
  it('matches the published equation', () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780
    expect(restingKcal(man)).toBe(1780);
    // 10*55 + 6.25*160 - 5*40 - 161 = 1189
    expect(restingKcal(woman)).toBe(1189);
  });

  it('applies the activity factor', () => {
    expect(maintenanceKcal(man)).toBeCloseTo(1780 * 1.55, 6);
  });
});

describe('daily target', () => {
  it('rounds to the nearest 10 kcal', () => {
    expect(dailyKcalTarget(man)).toBe(2760);
  });

  it('never goes under the safe floor', () => {
    // 1189 * 1.2 - 500 = 926.8, floored to 1200
    expect(dailyKcalTarget(woman)).toBe(1200);
  });

  it('uses the override when set', () => {
    expect(dailyKcalTarget({ ...man, kcalOverride: 2345 })).toBe(2345);
  });

  it('splits macros so their energy matches the target', () => {
    const m = macroTargets(man);
    expect(m.protein).toBe(96);
    const energy = m.protein * 4 + m.carbs * 4 + m.fat * 9;
    expect(Math.abs(energy - m.kcal)).toBeLessThanOrEqual(10);
  });
});

describe('units', () => {
  it('converts pounds and kilograms both ways', () => {
    expect(lbToKg(kgToLb(72.5))).toBeCloseTo(72.5, 10);
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
  });

  it('converts height', () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(feetInchesToCm(5, 11)).toBeCloseTo(180.34, 2);
  });
});
