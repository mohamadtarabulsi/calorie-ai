import { describe, expect, it } from 'vitest';

import { expandUpcE, hasValidCheckDigit, normalizeBarcode, productUrl, readProduct } from '../src/core/barcode';

const id = () => 'x';

/** Trimmed copies of two real answers from Open Food Facts (ODbL). */
const COKE = {
  code: '0049000028904',
  status: 'success',
  product: {
    product_name: 'Coca-Cola Original Taste Soda',
    brands: 'Coca-Cola',
    serving_quantity: 355,
    serving_quantity_unit: 'ml',
    nutriments: { 'energy-kcal_100g': 39.4366197183099, carbohydrates_100g: 10.9859154929577, proteins_100g: 0, fat_100g: 0 },
  },
};
const NUTELLA = {
  code: '3017620422003',
  status: 'success',
  product: {
    product_name: 'Nutella',
    brands: 'Nutella, Ferrero',
    nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 },
  },
};

function found(data: unknown) {
  const r = readProduct(data, id);
  if (r.kind !== 'found') throw new Error('expected a product');
  return r.product;
}
const withNutriments = (nutriments: Record<string, unknown>) => ({ product: { product_name: 'Bar', nutriments } });

describe('barcodes', () => {
  it('checks the last digit', () => {
    expect(hasValidCheckDigit('049000028904')).toBe(true);
    expect(hasValidCheckDigit('3017620422003')).toBe(true);
    expect(hasValidCheckDigit('3017620422004')).toBe(false);
  });

  it('files UPC-A under 13 digits and leaves EAN alone', () => {
    expect(normalizeBarcode('0 49000 02890 4')).toBe('0049000028904');
    expect(normalizeBarcode('3017620422003')).toBe('3017620422003');
    expect(normalizeBarcode('96385074')).toBe('96385074');
    expect(normalizeBarcode('00049000028904')).toBe('0049000028904');
  });

  it('turns down anything that is not a product code', () => {
    for (const bad of ['', '12345', 'https://example.com', '3017620422004', '../../etc']) expect(normalizeBarcode(bad)).toBeNull();
  });

  it('expands the short UPC-E codes on cans and gum', () => {
    expect(expandUpcE('04252614')).toBe('042100005264');
    expect(expandUpcE('01234565')).toBe('012345000065');
    expect(normalizeBarcode('04252614', 'upc_e')).toBe('0042100005264');
  });

  it('asks for the pinned API version and only the fields it reads', () => {
    expect(productUrl('3017620422003')).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v3\/product\/3017620422003\.json\?fields=/);
  });
});

describe('readProduct', () => {
  it('starts a drink at one serving', () => {
    const p = found(COKE);
    expect(p.title).toBe('Coca-Cola Original Taste Soda');
    expect(p.item.grams).toBe(355);
    expect((p.item.per100g.kcal * p.item.grams) / 100).toBeCloseTo(140, 0);
    expect(p.notes).toContain('One serving on the label is 355 ml.');
    expect(p.notes).toContain('1 g per ml');
  });

  it('starts at 100 g when the label has no serving', () => {
    const p = found(NUTELLA);
    expect(p.item).toMatchObject({ grams: 100, per100g: { kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9 } });
    expect(p.notes).toContain('no serving size');
  });

  it('adds the brand when the name leaves it out', () => {
    expect(found({ product: { ...COKE.product, product_name: 'Original', brands: 'Acme,Other' } }).title).toBe('Original, Acme');
  });

  it('converts kilojoules when calories are missing, and falls back to the macros', () => {
    expect(found(withNutriments({ energy_100g: 418.4, proteins_100g: 5 })).item.per100g.kcal).toBeCloseTo(100);
    expect(found(withNutriments({ proteins_100g: 10, carbohydrates_100g: 10, fat_100g: 10 })).item.per100g.kcal).toBe(170);
  });

  it('reads numbers typed as text and does not count a blank as zero', () => {
    expect(found(withNutriments({ 'energy-kcal_100g': '250', fat_100g: '' })).item.per100g.kcal).toBe(250);
    expect(readProduct(withNutriments({ 'energy-kcal_100g': '', proteins_100g: null }), id).kind).toBe('no-nutrition');
  });

  it('says so when macros are missing or disagree with the calories', () => {
    expect(found(withNutriments({ 'energy-kcal_100g': 250 })).notes).toContain('missing from the entry');
    expect(found(withNutriments({ 'energy-kcal_100g': 100, proteins_100g: 10, carbohydrates_100g: 60, fat_100g: 10 })).notes).toContain("don't add up");
  });

  it('turns down entries that cannot be food', () => {
    expect(readProduct({ product: { product_name: 'Water filter' } }, id)).toEqual({ kind: 'no-nutrition', name: 'Water filter' });
    expect(readProduct(withNutriments({ 'energy-kcal_100g': 5390 }), id).kind).toBe('no-nutrition');
    expect(readProduct(withNutriments({ 'energy-kcal_100g': 400, proteins_100g: 90, carbohydrates_100g: 90, fat_100g: 1 }), id).kind).toBe('no-nutrition');
  });

  it('throws on something that is not a product answer', () => {
    expect(() => readProduct({ status: 'failure' }, id)).toThrow();
  });
});
