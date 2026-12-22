/**
 * Does a goal that follows weigh-ins still work when photo estimates are wrong? Simulated people
 * eat until their log says the goal is reached, for 12 weeks, with the app's own goal code.
 *   npm run eval:goal
 *
 * Weight follows calories exactly here and nobody's burn changes, so this shows what the method can
 * do, not what real people will.
 */
import { pathToFileURL } from 'node:url';

import { addDays } from '../src/core/dates';
import { weeklyGoal, WEIGH_EVERY_DAYS, type GoalLog } from '../src/core/goal';
import { dailyKcalTarget, formulaKcal } from '../src/core/targets';
import type { Meal, Profile, WeighIn } from '../src/core/types';
import { KCAL_PER_KG } from '../src/core/weight';
import { mulberry32 } from './metrics';

const DAYS = 84;
/** A man the formula gives about 2,400 kcal a day, who wants to eat 500 under that. */
const PROFILE: Profile = { sex: 'male', age: 35, heightCm: 170, weightKg: 85, activity: 'light', goal: 'lose', units: 'metric' };

type Setup = {
  /** Share of the real calories the photos show on average. */
  reads: number;
  /** Whether the goal follows the weigh-ins. Otherwise it stays on the formula. */
  weekly: boolean;
};

const meal = (id: string, date: string, kcal: number): Meal => ({
  id,
  date,
  loggedAt: `${date}T12:00:00.000Z`,
  slot: 'lunch',
  title: 'Meal',
  items: [{ id: 'a', name: 'Meal', grams: 100, per100g: { kcal, protein: 0, carbs: 0, fat: 0 }, confidence: 'medium' }],
  source: 'photo',
});

/** One person: kg lost in 12 weeks, and calories eaten under their burn a day in weeks 7 to 12. */
export function simulate({ reads, weekly }: Setup, seed: number) {
  const rand = mulberry32(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const burn = formulaKcal(PROFILE) + 300 * normal();
  const meals: Meal[] = [];
  const weights: WeighIn[] = [];
  const log: GoalLog = { meals, weights, exercises: [], skippedDays: [] };
  let profile: Profile = { ...PROFILE, autoGoal: weekly };
  let kg = PROFILE.weightKg;
  let under = 0;
  for (let i = 0; i < DAYS; i += 1) {
    const date = addDays('2026-01-01', i);
    profile = weeklyGoal(log, profile, date) ?? profile;
    // The day's plan is off by 10%, and one day in ten isn't logged.
    const eaten = (dailyKcalTarget(profile) / reads) * (1 + 0.1 * normal());
    if (rand() < 0.9) {
      // Each photo also misses by its own amount, a third or so either way.
      for (let m = 0; m < 3; m += 1) meals.push(meal(`${i}-${m}`, date, (eaten / 3) * reads * Math.exp(0.35 * normal() - 0.06)));
    }
    if (i % WEIGH_EVERY_DAYS === 0) weights.push({ date, kg: kg + 0.5 * normal() });
    kg += (eaten - burn) / KCAL_PER_KG;
    if (i >= DAYS / 2) under += (burn - eaten) / (DAYS / 2);
  }
  return { under, lost: PROFILE.weightKg - kg };
}

export function run(setup: Setup, people: number) {
  const all = Array.from({ length: people }, (_, i) => simulate(setup, i + 1));
  const at = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(q * xs.length)];
  const under = all.map((p) => p.under);
  return {
    gained: all.filter((p) => p.lost < 0).length / people,
    under: at(under, 0.5),
    low: at(under, 0.1),
    high: at(under, 0.9),
    lost: at(all.map((p) => p.lost), 0.5),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('photos read  goal       gained weight  kcal under burn, weeks 7-12 (middle 80%)  kg lost');
  for (const reads of [1, 0.96, 0.9, 0.82, 0.73]) {
    for (const weekly of [false, true]) {
      const r = run({ reads, weekly }, 400);
      const range = `${r.under.toFixed(0)} (${r.low.toFixed(0)} to ${r.high.toFixed(0)})`;
      console.log(
        `${`${Math.round(100 * (1 - reads))}% low`.padEnd(13)}${(weekly ? 'weekly' : 'formula').padEnd(11)}${`${(100 * r.gained).toFixed(0)}%`.padEnd(15)}${range.padEnd(42)}${r.lost.toFixed(1)}`,
      );
    }
  }
}
