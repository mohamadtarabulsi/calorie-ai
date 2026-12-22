import { itemNutrients, sumItems } from './nutrition';
import type { FoodItem } from './types';

/**
 * What the correction model looks at: only the two models' answers to a photo, never the photo
 * itself, so it works for any camera. The training script reads features from this same code
 * (eval/correction-data.ts), which keeps training and the app from drifting apart.
 */
export type Answer = {
  foods: { name: string; grams: number; kcal: number }[];
  protein: number;
  carbs: number;
  fat: number;
};

/** An answer in the shape the features read. Calories are rounded per food, as in the saved test answers. */
export function itemsAnswer(items: readonly FoodItem[]): Answer {
  const { protein, carbs, fat } = sumItems(items);
  return { foods: items.map((i) => ({ name: i.name, grams: i.grams, kcal: Math.round(itemNutrients(i).kcal) })), protein, carbs, fat };
}

/** Food groups by the words in a food's name. The first match wins; anything else is a vegetable. */
const GROUPS: readonly (readonly [string, RegExp])[] = [
  ['veg', /\b(cherry|grape) tomato|\b(green|string) beans?\b|\bsalad greens\b/],
  ['oil', /\b(oils?|butter|dressing|mayo|mayonnaise|sauces?|gravy|vinaigrette|aioli|ghee|pesto|hummus|margarine|ketchup|syrup)\b/],
  ['nuts', /\b(nuts?|almonds?|walnuts?|pecans?|cashews?|peanuts?|pistachios?|seeds?|avocados?|olives?|guacamole|bacon|sausages?|pepperoni)\b/],
  ['dairy', /\b(cheese|feta|parmesan|mozzarella|cheddar|yogurt|cream|milk|ricotta)\b/],
  ['sweet', /\b(cakes?|cookies?|brownies?|chocolate|dessert|pastry|muffins?|pie|pudding|donuts?|granola|honey|candy|tiramisu|cheesecake|strudel)\b/],
  ['bread', /\b(bread|pizza|toast|bagels?|buns?|rolls?|tortillas?|pita|naan|croissants?|burgers?|sandwich|wrap|flatbread|biscuits?|pancakes?|crepes?|waffles?)\b/],
  ['starch', /\b(rice|pasta|noodles?|spaghetti|macaroni|penne|lasagna|quinoa|couscous|potato(es)?|fries|bulgur|farro|barley|oatmeal|oats|porridge|buckwheat|corn|grits|polenta|beans?|lentils?|chickpeas?|plantains?|dumplings?|gnocchi|wheat berr(y|ies)|grains?)\b/],
  ['protein', /\b(chicken|beef|pork|steak|turkey|ham|lamb|duck|fish|salmon|tuna|cod|tilapia|shrimps?|prawns?|meat|meatballs?|eggs?|tofu|tempeh|ribs?|brisket|carnitas|crab|scallops?|kebab|cutlet)\b/],
  ['fruit', /\b(apples?|bananas?|berry|berries|blueberries|strawberr(y|ies)|raspberries|blackberries|melon|watermelon|cantaloupe|honeydew|pineapple|grapes?|oranges?|mango|peach(es)?|pears?|kiwi|papaya|fruit|cherry|cherries)\b/],
];
const GROUP_NAMES = ['veg', 'oil', 'nuts', 'dairy', 'sweet', 'bread', 'starch', 'protein', 'fruit'] as const;

export function foodGroup(name: string): string {
  const n = name.toLowerCase();
  return GROUPS.find(([, words]) => words.test(n))?.[0] ?? 'veg';
}

const ln = (x: number) => Math.log(Math.max(x, 1));
const total = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export const FEATURE_NAMES: readonly string[] = [
  'kcal', 'grams', 'kcal_gap', 'grams_gap', 'density', 'density_gap', 'fat_share', 'carb_share', 'protein_share', 'fat_share_gap',
  'foods', 'foods_gap', 'largest_share',
  ...GROUP_NAMES.map((g) => `${g}_kcal`),
  ...GROUP_NAMES.map((g) => `${g}_grams`),
  'oil_gap',
];

/** One row of numbers for a pair of answers, in the order of FEATURE_NAMES. */
export function correctionFeatures(first: Answer, second: Answer): number[] {
  const sides = [first, second].map((a) => {
    const kcal = total(a.foods.map((f) => f.kcal));
    const grams = total(a.foods.map((f) => f.grams));
    const share = (g: string, of: 'kcal' | 'grams') => total(a.foods.filter((f) => foodGroup(f.name) === g).map((f) => f[of])) / Math.max(of === 'kcal' ? kcal : grams, 1);
    const energy = Math.max(9 * a.fat + 4 * a.carbs + 4 * a.protein, 1);
    return {
      kcal: ln(kcal),
      grams: ln(grams),
      density: ln(kcal) - ln(grams),
      fat: (9 * a.fat) / energy,
      carb: (4 * a.carbs) / energy,
      protein: (4 * a.protein) / energy,
      foods: a.foods.length,
      largest: Math.max(0, ...a.foods.map((f) => f.kcal)) / Math.max(kcal, 1),
      groupKcal: GROUP_NAMES.map((g) => share(g, 'kcal')),
      groupGrams: GROUP_NAMES.map((g) => share(g, 'grams')),
    };
  });
  const [a, b] = sides;
  const mid = (x: number, y: number) => (x + y) / 2;
  return [
    mid(a.kcal, b.kcal), mid(a.grams, b.grams), a.kcal - b.kcal, a.grams - b.grams, mid(a.density, b.density), a.density - b.density,
    mid(a.fat, b.fat), mid(a.carb, b.carb), mid(a.protein, b.protein), a.fat - b.fat,
    mid(a.foods, b.foods), a.foods - b.foods, mid(a.largest, b.largest),
    ...a.groupKcal.map((x, i) => mid(x, b.groupKcal[i])),
    ...a.groupGrams.map((x, i) => mid(x, b.groupGrams[i])),
    a.groupKcal[1] - b.groupKcal[1],
  ];
}

/** A leaf is a number; a split is [feature, threshold, branch when at or below it, branch when above]. */
export type Tree = number | readonly [feature: number, threshold: number, atOrBelow: Tree, above: Tree];

export type CorrectionModel = {
  /** True weight over estimated weight on phone photos of weighed food: the first model alone, and the blend of both. */
  portion: { first: number; blend: number };
  /** No correction multiplies or divides an estimate by more than this. */
  limit: number;
  /** Small trees that add up to the log of true over estimated calories per gram. */
  trees: readonly Tree[];
};

/** A photo taken by hand, or one from the fixed overhead camera that shot the sample photos. */
export type Camera = 'phone' | 'rig';

function leaf(tree: Tree, x: readonly number[]): number {
  let t = tree;
  while (typeof t !== 'number') t = x[t[0]] <= t[1] ? t[2] : t[3];
  return t;
}

/**
 * What to multiply the blended calories by, or the first model's when the second has no answer
 * (null). The portion part is for photos taken by hand. In
 * both phone sets the first model's weights need raising by about a third, at nearly every size
 * of estimate; on the cafeteria rig that shot the sample photos they need almost nothing. The
 * sets also differ in food and kitchen, so the camera is a likely reason, not a proven one.
 */
export function correctionFactor(first: Answer, second: Answer | null, model: CorrectionModel, camera: Camera = 'phone'): number {
  const x = correctionFeatures(first, second ?? first);
  const density = total(model.trees.map((t) => leaf(t, x)));
  const log = density + (camera === 'phone' ? Math.log(second ? model.portion.blend : model.portion.first) : 0);
  const most = Math.log(model.limit);
  return Math.exp(Math.min(most, Math.max(-most, log)));
}
