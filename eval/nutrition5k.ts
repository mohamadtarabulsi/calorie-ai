/**
 * Nutrition5k (Thames et al., CVPR 2021): about 5,000 dishes from a campus cafeteria, each built
 * on a scale one ingredient at a time, with nutrition from the USDA Food and Nutrient Database.
 * Released under CC BY 4.0. https://github.com/google-research-datasets/Nutrition5k
 */

export const BUCKET = 'https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset';

export type Dish = {
  id: string;
  kcal: number;
  massG: number;
  fatG: number;
  carbsG: number;
  proteinG: number;
  ingredients: { name: string; grams: number }[];
};

/**
 * One CSV row: dish_id, total_calories, total_mass, total_fat, total_carb, total_protein, then
 * seven fields per ingredient: id, name, grams, calories, fat, carb, protein.
 */
export function parseDishRow(line: string): Dish | null {
  const f = line.trim().split(',');
  if (f.length < 6 || !f[0].startsWith('dish_')) return null;
  const ingredients: Dish['ingredients'] = [];
  let i = 6;
  while (i < f.length) {
    if (!f[i].startsWith('ingr_')) return null; // a comma inside a name would land here
    ingredients.push({ name: f[i + 1], grams: Number(f[i + 2]) });
    i += 7;
  }
  const n = (s: string) => Number(s);
  return {
    id: f[0],
    kcal: n(f[1]),
    massG: n(f[2]),
    fatG: n(f[3]),
    carbsG: n(f[4]),
    proteinG: n(f[5]),
    ingredients,
  };
}

export function parseDishCsv(text: string): { dishes: Dish[]; skipped: number } {
  const dishes: Dish[] = [];
  let skipped = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const dish = parseDishRow(line);
    if (dish) dishes.push(dish);
    else skipped += 1;
  }
  return { dishes, skipped };
}

export const imageUrl = (dishId: string) => `${BUCKET}/imagery/realsense_overhead/${dishId}/rgb.png`;
