import { z } from 'zod';

import { atwaterKcal } from './nutrition';
import type { FoodItem } from './types';

const KJ_PER_KCAL = 4.184;

/** The last digit of a UPC or EAN code is a checksum of the others. */
export function hasValidCheckDigit(code: string): boolean {
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-E is a 12-digit UPC-A with its zeros squeezed out. */
export function expandUpcE(code: string): string {
  const d = code.slice(1, 7);
  const last = d[5];
  const body =
    last <= '2'
      ? `${d.slice(0, 2)}${last}0000${d.slice(2, 5)}`
      : last === '3'
        ? `${d.slice(0, 3)}00000${d.slice(3, 5)}`
        : last === '4'
          ? `${d.slice(0, 4)}00000${d[4]}`
          : `${d.slice(0, 5)}0000${last}`;
  return `${code[0]}${body}${code[7]}`;
}

/**
 * The code as Open Food Facts files it: 8 digits for EAN-8, otherwise 13 with leading zeros.
 * Null when it isn't a product barcode or a digit is wrong.
 */
export function normalizeBarcode(text: string, type?: string): string | null {
  let code = text.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code)) return null;
  if (type === 'upc_e' && code.length === 8) code = expandUpcE(code);
  if (code.length === 14 && code.startsWith('0')) code = code.slice(1);
  if (![8, 12, 13].includes(code.length)) return null;
  if (!hasValidCheckDigit(code)) return null;
  return code.length === 12 ? `0${code}` : code;
}

const PRODUCT_FIELDS = [
  'product_name',
  'brands',
  'serving_quantity',
  'serving_quantity_unit',
  'nutriments',
];

export const productUrl = (code: string) =>
  `https://world.openfoodfacts.org/api/v3/product/${code}.json?fields=${PRODUCT_FIELDS.join(',')}`;

/** Volunteers type these in, so a number can arrive as text or be missing. */
const amount = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce.number().nonnegative().finite().optional().catch(undefined),
);

const ProductSchema = z.object({
  product: z.object({
    product_name: z.string().optional().catch(undefined),
    brands: z.string().optional().catch(undefined),
    serving_quantity: amount,
    serving_quantity_unit: z.string().optional().catch(undefined),
    nutriments: z
      .object({
        'energy-kcal_100g': amount,
        'energy-kj_100g': amount,
        energy_100g: amount,
        proteins_100g: amount,
        carbohydrates_100g: amount,
        fat_100g: amount,
      })
      .optional()
      .catch(undefined),
  }),
});

export type Product = { title: string; item: FoodItem; notes: string };
export type ProductResult = { kind: 'found'; product: Product } | { kind: 'no-nutrition'; name: string };

const MAX_SERVING_G = 2000;

/** Turns an Open Food Facts answer into one food. Throws if the answer isn't a product. */
export function readProduct(data: unknown, makeId: () => string): ProductResult {
  const { product: p } = ProductSchema.parse(data);
  const name = p.product_name?.trim() || 'Packaged food';
  const brand = p.brands?.split(',')[0].trim();
  const title = (brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name}, ${brand}` : name).slice(0, 80);

  const n = p.nutriments;
  const protein = n?.proteins_100g;
  const carbs = n?.carbohydrates_100g;
  const fat = n?.fat_100g;
  const macros = { protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 };
  const missingMacro = protein === undefined || carbs === undefined || fat === undefined;
  const kj = n?.['energy-kj_100g'] ?? n?.energy_100g;
  const kcal = n?.['energy-kcal_100g'] ?? (kj === undefined ? undefined : kj / KJ_PER_KCAL) ?? (missingMacro ? undefined : atwaterKcal(macros));
  // Nothing edible holds more than 900 kcal or 100 g of macros in 100 g. A little slack is for rounding.
  if (kcal === undefined || kcal > 910 || macros.protein + macros.carbs + macros.fat > 105) return { kind: 'no-nutrition', name: title };

  const unit = p.serving_quantity_unit?.toLowerCase();
  const serving = unit === undefined || unit === 'g' || unit === 'ml' ? p.serving_quantity : undefined;
  const hasServing = serving !== undefined && serving >= 1 && serving <= MAX_SERVING_G;

  const notes = [
    hasServing ? `One serving on the label is ${Math.round(serving)} ${unit ?? 'g'}.` : 'The entry has no serving size, so this starts at 100 g.',
    unit === 'ml' ? 'Drinks are counted as 1 g per ml.' : '',
    missingMacro ? 'Some of protein, carbs or fat is missing from the entry.' : '',
    !missingMacro && Math.abs(kcal - atwaterKcal(macros)) > Math.max(30, 0.3 * kcal) ? "The calories and macros in the entry don't add up, so check the label." : '',
    'Nutrition from Open Food Facts, entered by volunteers.',
  ];
  return {
    kind: 'found',
    product: {
      title,
      item: {
        id: makeId(),
        name: title,
        grams: hasServing ? Math.round(serving) : 100,
        per100g: { kcal, ...macros },
        confidence: 'high',
      },
      notes: notes.filter(Boolean).join(' '),
    },
  };
}
