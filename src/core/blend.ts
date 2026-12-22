import { sumItems, totalGrams } from './nutrition';
import type { FoodItem } from './types';

/**
 * Two models' calorie totals for the same photo, combined by their geometric mean. Chosen on
 * training dishes before the test dishes were run. On all 507 test dishes, keeping the first
 * answer where the second model failed, it cut the calorie error from 31.8% to 29.6%
 * (eval/ACCURACY.md, "Photo only: what else helps").
 */
export function blendedKcal(first: number, second: number): number {
  if (!(first > 0) || !(second > 0)) return first;
  return Math.sqrt(first * second);
}

/** A photo taken by hand, or one from the fixed overhead camera that shot the sample photos. */
export type Camera = 'phone' | 'rig';

/**
 * Both models read photos taken by hand a little low, so those estimates are raised by one factor:
 * `both` for the blend, `first` for the first model until the second answers. Learned from 705
 * phone photos of weighed meals (ACETADA) by eval/correction.py. With the person in the photo left
 * out of the fit, it cut the average miss from 20.0% to 18.1% and the undercount from 14% to 4%.
 * It also helped on the three other sets of phone photos. Trained trees didn't, so there are none.
 */
export const PHONE_FACTOR = { both: 1.117, first: 1.104 } as const;

/**
 * The foods to show for a photo: the first answer's, with every portion scaled by the same
 * factor so the meal adds up to the blended total. Names, per-100 g values and the macro split
 * stay the first model's. `second` is null until the second model answers, or when it fails.
 */
export function photoEstimate(first: FoodItem[], second: readonly FoodItem[] | null, camera: Camera): FoodItem[] {
  const kcal = sumItems(first).kcal;
  if (!(kcal > 0)) return first;
  const secondKcal = second ? sumItems(second).kcal : 0;
  const raise = camera === 'rig' ? 1 : secondKcal > 0 ? PHONE_FACTOR.both : PHONE_FACTOR.first;
  const target = blendedKcal(kcal, secondKcal) * raise;
  return first.map((item) => ({ ...item, grams: Math.max(1, Math.round((item.grams * target) / kcal)) }));
}

/** Pure fat is about 900 kcal per 100 g, so nothing can hold more. */
const MAX_PER_100G = 900;

/**
 * The foods when the whole meal was on a scale. The portions add up to that weight and keep the
 * first model's split. Calories per gram are the geometric mean of the two models', or the first
 * model's until the second answers. On the 507 test dishes this left an error of 23.0%, against
 * 29.1% for the same two answers without the weight (npm run eval:range).
 */
export function weighedEstimate(first: FoodItem[], second: readonly FoodItem[] | null, grams: number): FoodItem[] {
  const guessed = totalGrams(first);
  if (!(guessed > 0) || !(grams > 0)) return first;
  const density = (items: readonly FoodItem[]) => sumItems(items).kcal / totalGrams(items);
  const both = second && totalGrams(second) > 0 ? blendedKcal(density(first), density(second)) : density(first);
  const richer = density(first) > 0 ? both / density(first) : 1;
  return first.map((item) => {
    const k = Math.min(richer, MAX_PER_100G / Math.max(item.per100g.kcal, 1));
    const { kcal, protein, carbs, fat } = item.per100g;
    return {
      ...item,
      grams: Math.max(1, Math.round((item.grams * grams) / guessed)),
      per100g: { kcal: kcal * k, protein: protein * k, carbs: carbs * k, fat: fat * k },
    };
  });
}
