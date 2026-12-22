import type { ActivityLevel, Goal, Nutrients, Profile, Sex } from './types';

/** Standard multipliers from resting energy to total daily energy. */
export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Mostly sitting',
  light: 'Light exercise 1 to 3 days a week',
  moderate: 'Exercise 3 to 5 days a week',
  active: 'Hard exercise 6 to 7 days a week',
  very_active: 'Physical job or training twice a day',
};

/** Daily change from maintenance: about 0.45 kg (1 lb) a week to lose, a slow lean gain to gain. */
export const GOAL_ADJUSTMENT: Record<Goal, number> = {
  lose: -500,
  maintain: 0,
  gain: 300,
};

/** Common clinical floors for unsupervised diets. */
export const MIN_DAILY_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };

export const DEFAULT_PROFILE: Profile = {
  sex: 'male',
  age: 30,
  heightCm: 175,
  weightKg: 75,
  activity: 'light',
  goal: 'maintain',
  units: 'imperial',
};

/** Resting energy by the Mifflin-St Jeor equation (1990). */
export function restingKcal(p: Pick<Profile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return p.sex === 'male' ? base + 5 : base - 161;
}

/** Daily burn by formula: resting energy times an activity factor. */
export function formulaKcal(p: Profile): number {
  return restingKcal(p) * ACTIVITY_FACTORS[p.activity];
}

/** Daily burn, measured from the person's own log once there is enough of it, else by formula. */
export function maintenanceKcal(p: Profile): number {
  return p.measuredKcal ?? formulaKcal(p);
}

export function dailyKcalTarget(p: Profile): number {
  if (p.kcalOverride && p.kcalOverride > 0) return Math.round(p.kcalOverride);
  const target = maintenanceKcal(p) + GOAL_ADJUSTMENT[p.goal];
  const floored = Math.max(target, MIN_DAILY_KCAL[p.sex]);
  return Math.round(floored / 10) * 10;
}

/**
 * Macro targets in grams: protein at 1.6 g per kg when losing or gaining and 1.2 g per kg
 * otherwise, fat at 30% of energy, carbohydrate for the rest.
 */
export function macroTargets(p: Profile): Nutrients {
  const kcal = dailyKcalTarget(p);
  const proteinPerKg = p.goal === 'maintain' ? 1.2 : 1.6;
  const protein = Math.round(proteinPerKg * p.weightKg);
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat };
}

export const LB_PER_KG = 2.2046226218;
export const CM_PER_IN = 2.54;

export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_IN);
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_IN;
}
