import type { FoodItem, Nutrients } from './types';

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** Atwater factors: kcal per gram of protein, carbohydrate and fat. */
export const ATWATER = { protein: 4, carbs: 4, fat: 9 } as const;

export function add(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
  };
}

export function scale(n: Nutrients, factor: number): Nutrients {
  return {
    kcal: n.kcal * factor,
    protein: n.protein * factor,
    carbs: n.carbs * factor,
    fat: n.fat * factor,
  };
}

/** Nutrition for the portion actually on the plate. */
export function itemNutrients(item: Pick<FoodItem, 'grams' | 'per100g'>): Nutrients {
  return scale(item.per100g, item.grams / 100);
}

export function sumItems(items: readonly Pick<FoodItem, 'grams' | 'per100g'>[]): Nutrients {
  return items.reduce((total, item) => add(total, itemNutrients(item)), ZERO);
}

export function totalGrams(items: readonly Pick<FoodItem, 'grams'>[]): number {
  return items.reduce((total, item) => total + item.grams, 0);
}

/** Energy implied by the macros alone. */
export function atwaterKcal(n: Pick<Nutrients, 'protein' | 'carbs' | 'fat'>): number {
  return n.protein * ATWATER.protein + n.carbs * ATWATER.carbs + n.fat * ATWATER.fat;
}

/** Whole calories, macros to one decimal place below 10 g and whole grams above. */
export function rounded(n: Nutrients): Nutrients {
  const macro = (g: number) => (g < 10 ? Math.round(g * 10) / 10 : Math.round(g));
  return {
    kcal: Math.round(n.kcal),
    protein: macro(n.protein),
    carbs: macro(n.carbs),
    fat: macro(n.fat),
  };
}

/** Share of energy from each macro, 0 to 1. Uses Atwater energy so the three parts add up to 1. */
export function macroSplit(n: Nutrients): { protein: number; carbs: number; fat: number } {
  const energy = atwaterKcal(n);
  if (energy <= 0) return { protein: 0, carbs: 0, fat: 0 };
  return {
    protein: (n.protein * ATWATER.protein) / energy,
    carbs: (n.carbs * ATWATER.carbs) / energy,
    fat: (n.fat * ATWATER.fat) / energy,
  };
}
