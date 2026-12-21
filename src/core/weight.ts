import type { WeighIn } from './types';

/** Energy in a kilogram of body weight change, the usual 3,500 kcal per pound. */
export const KCAL_PER_KG = 7700;
/** Days of history the estimate looks back over. */
export const WINDOW_DAYS = 28;
export const MIN_SPAN_DAYS = 14;
export const MIN_WEIGH_INS = 5;
/** Share of days between the first and last weigh-in that need food logged. */
export const MIN_LOGGED = 0.75;

/** How far a formula plus an activity guess can sit from one person's real burn, in kcal (assumed). */
const FORMULA_SD = 300;
/** Water and food move body weight this much from day to day, in kg (assumed, used as a floor). */
const DAILY_SWING_KG = 0.5;

export type LoggedDay = { date: string; kcal: number; exercise: number };

export type Burn =
  | { ready: false; need: string }
  | {
      ready: true;
      /** Daily burn without logged exercise, the same quantity the formula gives. */
      kcal: number;
      /** One standard error. */
      plusMinus: number;
      changeKg: number;
      days: number;
    };

const DAY_MS = 86_400_000;
const dayNumber = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / DAY_MS);
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** One weigh-in a day, oldest first. A second one on the same day replaces the first. */
export function withWeighIn(weights: readonly WeighIn[], w: WeighIn): WeighIn[] {
  return [...weights.filter((x) => x.date !== w.date), w].sort((a, b) => a.date.localeCompare(b.date));
}

/** Least-squares line through the weigh-ins, with the standard error of its slope. */
export function weightTrend(weights: readonly WeighIn[]) {
  const x = weights.map((w) => dayNumber(w.date));
  const y = weights.map((w) => w.kg);
  const mx = mean(x);
  const my = mean(y);
  const sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0);
  const slope = sxx > 0 ? x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / sxx : 0;
  const at = (date: string) => my + slope * (dayNumber(date) - mx);
  const rss = weights.reduce((s, w) => s + (w.kg - at(w.date)) ** 2, 0);
  const spread = weights.length > 2 ? Math.sqrt(rss / (weights.length - 2)) : 0;
  return { slope, at, slopeError: sxx > 0 ? Math.max(spread, DAILY_SWING_KG) / Math.sqrt(sxx) : Infinity };
}

/**
 * What the person actually burns, worked out from what they logged and how their weight moved:
 * calories eaten, less the calories that went into (or came out of) body weight.
 *
 * It is measured in logged calories. If the photo estimates run 10% low for someone, so does
 * this number, and a target built on it still lands where it should. The result is averaged
 * with the formula's, weighted by how certain each one is, so a noisy fortnight moves it little.
 */
export function measuredBurn(input: {
  weights: readonly WeighIn[];
  days: readonly LoggedDay[];
  /** Left out of the food average, since the day isn't over. */
  today: string;
  formulaKcal: number;
}): Burn {
  const latest = input.weights.at(-1);
  if (!latest) return { ready: false, need: 'Weigh yourself a few times a week, at the same time of day.' };
  const end = dayNumber(latest.date);
  const weights = input.weights.filter((w) => dayNumber(w.date) > end - WINDOW_DAYS);
  const start = dayNumber(weights[0].date);
  const span = end - start;
  if (weights.length < MIN_WEIGH_INS) {
    const more = MIN_WEIGH_INS - weights.length;
    return { ready: false, need: `${more} more weigh-in${more === 1 ? '' : 's'} to go, spread over at least two weeks.` };
  }
  if (span < MIN_SPAN_DAYS) {
    const more = MIN_SPAN_DAYS - span;
    return { ready: false, need: `Weigh in again in ${more} day${more === 1 ? '' : 's'}. It takes two weeks to see past water weight.` };
  }

  const inWindow = input.days.filter((d) => d.date !== input.today && dayNumber(d.date) >= start && dayNumber(d.date) < end && d.kcal > 0);
  // A day with less than half the usual food is a day someone forgot to finish logging.
  const usual = inWindow.map((d) => d.kcal).sort((a, b) => a - b)[Math.floor(inWindow.length / 2)] ?? 0;
  const days = inWindow.filter((d) => d.kcal >= usual / 2);
  const needed = Math.ceil(MIN_LOGGED * span);
  if (days.length < needed) {
    return { ready: false, need: `Food is logged on ${days.length} of the ${span} days between weigh-ins. It needs ${needed}.` };
  }

  const { slope, slopeError } = weightTrend(weights);
  const measured = mean(days.map((d) => d.kcal)) - mean(days.map((d) => d.exercise)) - slope * KCAL_PER_KG;
  const error = slopeError * KCAL_PER_KG;
  const trust = FORMULA_SD ** 2 / (FORMULA_SD ** 2 + error ** 2);
  return {
    ready: true,
    kcal: Math.round((trust * measured + (1 - trust) * input.formulaKcal) / 10) * 10,
    plusMinus: Math.round((Math.sqrt(trust) * error) / 10) * 10,
    changeKg: slope * span,
    days: span,
  };
}
