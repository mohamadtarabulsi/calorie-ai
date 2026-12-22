import { correctionFactor, itemsAnswer, type Camera, type CorrectionModel } from './correct';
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
 * The foods to show for a photo: the first answer's, with every portion scaled by the same
 * factor so the meal adds up to the corrected total. Names, per-100 g values and the macro split
 * stay the first model's. `second` is null until the second model answers, or when it fails.
 */
export function photoEstimate(first: FoodItem[], second: readonly FoodItem[] | null, model: CorrectionModel, camera: Camera = 'phone'): FoodItem[] {
  const kcal = sumItems(first).kcal;
  if (!(kcal > 0)) return first;
  const secondKcal = second ? sumItems(second).kcal : 0;
  const answered = second && secondKcal > 0 ? itemsAnswer(second) : null;
  const target = (answered ? blendedKcal(kcal, secondKcal) : kcal) * correctionFactor(itemsAnswer(first), answered, model, camera);
  return first.map((item) => ({ ...item, grams: Math.max(1, Math.round((item.grams * target) / kcal)) }));
}
