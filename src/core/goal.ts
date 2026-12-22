import { addDays } from './dates';
import { sumItems } from './nutrition';
import { dailyKcalTarget, formulaKcal } from './targets';
import type { Exercise, Meal, Profile, WeighIn } from './types';
import { measuredBurn, WINDOW_DAYS, type Burn, type LoggedDay } from './weight';

/** Often enough to catch a goal that isn't working, slow enough to see past water weight. */
export const CHECK_EVERY_DAYS = 7;
/** Days without a weigh-in before the app asks for one. */
export const WEIGH_EVERY_DAYS = 3;
/** A smaller move than this, in kcal, happens without a message. */
const WORTH_SAYING = 30;

export type GoalLog = {
  meals: readonly Meal[];
  exercises: readonly Exercise[];
  weights: readonly WeighIn[];
  /** Days the person said they didn't log in full. */
  skippedDays: readonly string[];
};

function loggedDays(log: GoalLog, end: string): LoggedDay[] {
  const days = new Map<string, LoggedDay>();
  for (let i = 0; i < WINDOW_DAYS; i += 1) {
    const date = addDays(end, -i);
    if (!log.skippedDays.includes(date)) days.set(date, { date, kcal: 0, exercise: 0 });
  }
  for (const m of log.meals) {
    const day = days.get(m.date);
    if (day) day.kcal += sumItems(m.items).kcal;
  }
  for (const e of log.exercises) {
    const day = days.get(e.date);
    if (day) day.exercise += e.kcal;
  }
  return [...days.values()];
}

/** The daily burn this log implies, over the four weeks up to the last weigh-in. */
export function burnFromLog(log: GoalLog, profile: Profile, today: string): Burn {
  const end = log.weights.at(-1)?.date ?? today;
  return measuredBurn({ weights: log.weights, days: loggedDays(log, end), today, formulaKcal: formulaKcal(profile) });
}

/**
 * The profile with its goal moved to the burn measured this week, or null when it isn't time.
 *
 * This is what makes photo estimates usable. They can read a quarter low, and a goal from a
 * formula would then have the person eat a quarter more than planned. The measured burn reads low
 * by the same amount, so eating to it works however the estimates are off, as long as they stay
 * off by about the same.
 */
export function weeklyGoal(log: GoalLog, profile: Profile, today: string): Profile | null {
  if (profile.autoGoal === false) return null;
  const latest = log.weights.at(-1)?.date;
  const { measuredOn } = profile;
  if (!latest || (measuredOn && (today < addDays(measuredOn, CHECK_EVERY_DAYS) || latest <= measuredOn))) return null;
  const burn = burnFromLog(log, profile, today);
  if (!burn.ready) return null;
  const next = { ...profile, measuredKcal: burn.kcal, measuredOn: today };
  const from = dailyKcalTarget(profile);
  const to = dailyKcalTarget(next);
  return {
    ...next,
    goalMove: Math.abs(to - from) >= WORTH_SAYING ? { from, to } : undefined,
    pastGoals: to === from ? profile.pastGoals : [...(profile.pastGoals ?? []), { until: today, kcal: from }],
  };
}

/** The goal a day was eaten to, so a weekly move doesn't turn past days into misses. */
export function goalOn(profile: Profile, date: string): number {
  return profile.pastGoals?.find((g) => date < g.until)?.kcal ?? dailyKcalTarget(profile);
}

/** Whether to ask for a weigh-in: only from someone who logs food and lets the goal follow it. */
export function weighInDue(log: GoalLog, profile: Profile, today: string): boolean {
  if (profile.autoGoal === false || profile.kcalOverride || log.meals.length === 0) return false;
  const latest = log.weights.at(-1)?.date;
  return !latest || today >= addDays(latest, WEIGH_EVERY_DAYS);
}
