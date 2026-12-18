/**
 * Nutrition5k's food table: the 555 ingredients its dishes are built from, with calories and
 * macros per gram from the USDA Food and Nutrient Database. A dish's label is the sum of
 * grams x these values, so the table reproduces the labels exactly when the grams are known.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { BUCKET } from './nutrition5k';

/** Per gram, as in ingredients_metadata.csv. */
export type Food = { name: string; kcal: number; fat: number; carbs: number; protein: number };

export const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Ingredient names that are oil, butter or dressing added to a dish. */
export const ADDED_FAT = /\boil\b|^butter$|margarine|mayonnaise|dressing|vinaigrette|pesto|aioli|ghee/;

/** Reads the table from the data folder, downloading it there first if it is missing (about 30 KB). */
export async function loadFoodTable(dataDir: string): Promise<Food[]> {
  const file = path.join(dataDir, 'ingredients_metadata.csv');
  if (!existsSync(file)) {
    const res = await fetch(`${BUCKET}/metadata/ingredients_metadata.csv`);
    if (!res.ok) throw new Error(`Could not download the ingredient table: ${res.status}`);
    await writeFile(file, await res.text());
  }
  const lines = (await readFile(file, 'utf8')).trim().split('\n').slice(1);
  return lines.map((line) => {
    // ingr,id,cal/g,fat(g),carb(g),protein(g); a few names hold commas, so split from the right.
    const f = line.split(',');
    const n = f.length;
    return {
      name: normalize(f.slice(0, n - 5).join(',')),
      kcal: Number(f[n - 4]),
      fat: Number(f[n - 3]),
      carbs: Number(f[n - 2]),
      protein: Number(f[n - 1]),
    };
  });
}
