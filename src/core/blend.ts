import { sumItems } from './nutrition';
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

/**
 * The first answer's foods, with every portion scaled by the same factor so the meal adds up
 * to the blended total. Names, per-100 g values and the macro split stay the first model's.
 */
export function applySecondOpinion(items: FoodItem[], secondKcal: number): FoodItem[] {
  const first = sumItems(items).kcal;
  const target = blendedKcal(first, secondKcal);
  if (!(first > 0) || target === first) return items;
  const factor = target / first;
  return items.map((item) => ({ ...item, grams: Math.max(1, Math.round(item.grams * factor)) }));
}
