import { describe, expect, it } from 'vitest';

import { run } from '../eval/goal';
import { addDays } from '../src/core/dates';
import { burnFromLog, goalOn, weeklyGoal, weighInDue, type GoalLog } from '../src/core/goal';
import { dailyKcalTarget, formulaKcal } from '../src/core/targets';
import type { Meal, Profile } from '../src/core/types';
import { KCAL_PER_KG } from '../src/core/weight';

const START = '2026-01-01';
const day = (i: number) => addDays(START, i);
const PROFILE: Profile = { sex: 'male', age: 35, heightCm: 178, weightKg: 85, activity: 'light', goal: 'lose', units: 'metric' };

const meal = (date: string, kcal: number): Meal => ({
  id: `${date}-${kcal}`,
  date,
  loggedAt: `${date}T18:00:00.000Z`,
  slot: 'dinner',
  title: 'Dinner',
  items: [{ id: 'a', name: 'Dinner', grams: 100, per100g: { kcal, protein: 0, carbs: 0, fat: 0 }, confidence: 'medium' }],
  source: 'photo',
});
const empty = (): GoalLog => ({ meals: [], exercises: [], weights: [], skippedDays: [] });

/** Someone who eats `eats`, logs `logs` of it, burns `burns` and weighs in every day. */
function log(days: number, o: { eats: number; logs?: number; burns: number }): GoalLog {
  const dates = Array.from({ length: days }, (_, i) => day(i));
  return {
    ...empty(),
    meals: dates.map((d) => meal(d, o.eats * (o.logs ?? 1))),
    weights: dates.map((date, i) => ({ date, kg: 85 + ((o.eats - o.burns) * i) / KCAL_PER_KG })),
  };
}

describe('weeklyGoal', () => {
  const formula = formulaKcal(PROFILE);

  it('waits until there is enough to go on', () => {
    expect(weeklyGoal(empty(), PROFILE, day(0))).toBeNull();
    expect(weeklyGoal(log(10, { eats: 2000, burns: 2400 }), PROFILE, day(10))).toBeNull();
  });

  it('moves the goal to what the person burns, and says so', () => {
    const next = weeklyGoal(log(28, { eats: 2000, burns: 2000 }), PROFILE, day(28));
    expect(next?.measuredOn).toBe(day(28));
    expect(next?.measuredKcal).toBeLessThan(formula - 300);
    expect(next?.goalMove).toEqual({ from: dailyKcalTarget(PROFILE), to: dailyKcalTarget(next!) });
  });

  it('keeps the old goal for the days before the move', () => {
    const before = dailyKcalTarget(PROFILE);
    const first = weeklyGoal(log(28, { eats: 2000, burns: 2000 }), PROFILE, day(28))!;
    const second = weeklyGoal(log(40, { eats: 1500, burns: 2600 }), first, day(40))!;
    expect(goalOn(second, day(27))).toBe(before);
    expect(goalOn(second, day(28))).toBe(dailyKcalTarget(first));
    expect(goalOn(second, day(40))).toBe(dailyKcalTarget(second));
    expect(goalOn(PROFILE, day(3))).toBe(before);
  });

  it('checks once a week, and only with a new weigh-in', () => {
    const l = log(40, { eats: 2000, burns: 2000 });
    const done = { ...PROFILE, measuredKcal: 2000, measuredOn: day(33) };
    expect(weeklyGoal(l, done, day(39))).toBeNull();
    expect(weeklyGoal(l, done, day(40))).not.toBeNull();
    expect(weeklyGoal({ ...l, weights: l.weights.slice(0, 34) }, done, day(40))).toBeNull();
  });

  it('says nothing about a move too small to matter', () => {
    const l = log(28, { eats: 2000, burns: 2000 });
    const first = weeklyGoal(l, PROFILE, day(28))!;
    const again = weeklyGoal(l, { ...first, measuredOn: day(20) }, day(28));
    expect(again?.goalMove).toBeUndefined();
  });

  it('leaves someone who chose the formula alone', () => {
    expect(weeklyGoal(log(28, { eats: 2000, burns: 2000 }), { ...PROFILE, autoGoal: false }, day(28))).toBeNull();
  });
});

describe('days not logged in full', () => {
  it('are left out of the burn', () => {
    const l = log(28, { eats: 2400, burns: 2400 });
    // Two thirds of a day's food, too much for the app to notice by itself.
    const short = [5, 6, 12, 13, 19].map(day);
    const meals = l.meals.map((m) => (short.includes(m.date) ? meal(m.date, 1600) : m));
    const kcal = (skippedDays: string[]) => {
      const b = burnFromLog({ ...l, meals, skippedDays }, { ...PROFILE, activity: 'light' }, day(28));
      if (!b.ready) throw new Error(b.need);
      return b.kcal;
    };
    expect(kcal([])).toBeLessThan(kcal(short) - 100);
    expect(Math.abs(kcal(short) - 2400)).toBeLessThan(50);
  });
});

describe('weighInDue', () => {
  const l = log(5, { eats: 2000, burns: 2000 });
  it('asks every three days, and only when it would be used', () => {
    expect(weighInDue(empty(), PROFILE, day(0))).toBe(false);
    expect(weighInDue({ ...l, weights: [] }, PROFILE, day(5))).toBe(true);
    expect(weighInDue(l, PROFILE, day(6))).toBe(false);
    expect(weighInDue(l, PROFILE, day(7))).toBe(true);
    expect(weighInDue(l, { ...PROFILE, autoGoal: false }, day(7))).toBe(false);
    expect(weighInDue(l, { ...PROFILE, kcalOverride: 1900 }, day(7))).toBe(false);
  });
});

describe('twelve weeks of photos that read low', () => {
  it('works on a weekly goal where a formula goal fails', () => {
    const compare = (reads: number) => [run({ reads, weekly: false }, 100), run({ reads, weekly: true }, 100)];
    const [slightly, slightlyWeekly] = compare(0.9);
    expect(slightly.gained).toBeGreaterThan(0.05);
    expect(slightlyWeekly.gained).toBeLessThan(0.05);
    const [badly, badlyWeekly] = compare(0.73);
    expect(badly.under).toBeLessThan(0);
    expect(badlyWeekly.under).toBeGreaterThan(200);
  });
});
