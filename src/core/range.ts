/**
 * How far a photo estimate can be from the plate, as a likely range around the number shown.
 *
 * The factors come from the accuracy tests, not from the model's own confidence: the true
 * calories divided by the estimate, 10th and 90th percentile. Small estimates are wrong by larger
 * factors than big ones, so there are three knots by estimate size and the factors in between are
 * interpolated on the log of the calories.
 *
 * - `phone`: photos taken by hand. 705 ACETADA photos and 199 NutritionVerse-Real meals, fitted by
 *   eval/correction.py.
 * - `overhead`: the sample photos' fixed camera. The 507 test dishes.
 * - `weighed`: the food was on a scale. The 507 test dishes; it held 83% of the ACETADA meals.
 *
 * `npm run eval:range` refits the last two and checks them on dishes left out of the fit.
 * test/range.test.ts fails if they and the saved results ever disagree.
 */
export type RangeKind = 'phone' | 'overhead' | 'weighed';

export type Knot = { kcal: number; low: number; high: number };

export const RANGE_KNOTS: Record<RangeKind, readonly [Knot, Knot, Knot]> = {
  phone: [
    { kcal: 156, low: 0.69, high: 2.25 },
    { kcal: 477, low: 0.74, high: 1.48 },
    { kcal: 817, low: 0.77, high: 1.43 },
  ],
  overhead: [
    { kcal: 65, low: 0.42, high: 2.29 },
    { kcal: 270, low: 0.65, high: 1.63 },
    { kcal: 513, low: 0.55, high: 1.42 },
  ],
  weighed: [
    { kcal: 56, low: 0.64, high: 2.12 },
    { kcal: 263, low: 0.75, high: 1.46 },
    { kcal: 547, low: 0.57, high: 1.18 },
  ],
};

/** The low and high factors for an estimate of this size. Flat outside the first and last knot. */
export function rangeFactors(kcal: number, knots: readonly Knot[]): { low: number; high: number } {
  const first = knots[0];
  const last = knots[knots.length - 1];
  if (!(kcal > first.kcal)) return { low: first.low, high: first.high };
  if (kcal >= last.kcal) return { low: last.low, high: last.high };
  const i = knots.findIndex((k) => k.kcal > kcal);
  const a = knots[i - 1];
  const b = knots[i];
  const t = Math.log(kcal / a.kcal) / Math.log(b.kcal / a.kcal);
  return { low: a.low + (b.low - a.low) * t, high: a.high + (b.high - a.high) * t };
}

const round = (n: number, step: number) => Math.round(n / step) * step;

/** The likely range in calories, rounded to 10 so it doesn't look more exact than it is. */
export function likelyRange(kcal: number, kind: RangeKind): { low: number; high: number } | null {
  if (!(kcal > 0)) return null;
  const f = rangeFactors(kcal, RANGE_KNOTS[kind]);
  const step = kcal < 50 ? 5 : 10;
  return { low: round(kcal * f.low, step), high: Math.max(round(kcal * f.high, step), step) };
}
