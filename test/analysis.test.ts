import { describe, expect, it } from 'vitest';

import { buildRequest, checkAnalysis, parseModelText, toResult, type ModelAnalysis } from '../src/core/analysis';

let n = 0;
const makeId = () => `id${++n}`;

const item = (over: Partial<ModelAnalysis['items'][number]> = {}): ModelAnalysis['items'][number] => ({
  name: 'white rice, cooked',
  grams: 180,
  kcal_per_100g: 130,
  protein_g_per_100g: 2.7,
  carbs_g_per_100g: 28.2,
  fat_g_per_100g: 0.3,
  confidence: 'high',
  ...over,
});

const analysis = (items: ModelAnalysis['items']): ModelAnalysis => ({
  is_food: true,
  title: 'Rice bowl',
  items,
  notes: 'Assumed no added oil.',
});

describe('checkAnalysis', () => {
  it('keeps consistent items unchanged', () => {
    const { items, warnings } = checkAnalysis(analysis([item()]), makeId);
    expect(warnings).toEqual([]);
    expect(items[0]).toMatchObject({ name: 'white rice, cooked', grams: 180, per100g: { kcal: 130 } });
  });

  it('drops items with no portion', () => {
    const { items, warnings } = checkAnalysis(analysis([item({ grams: 0 }), item({ grams: Number.NaN })]), makeId);
    expect(items).toHaveLength(0);
    expect(warnings).toHaveLength(2);
  });

  it('caps absurd portions', () => {
    const { items, warnings } = checkAnalysis(analysis([item({ grams: 9000 })]), makeId);
    expect(items[0].grams).toBe(2500);
    expect(warnings[0]).toMatch(/Capped/);
  });

  it('scales macros that do not fit in 100 g', () => {
    const { items } = checkAnalysis(
      analysis([item({ protein_g_per_100g: 60, carbs_g_per_100g: 60, fat_g_per_100g: 30, kcal_per_100g: 750 })]),
      makeId,
    );
    const p = items[0].per100g;
    expect(p.protein + p.carbs + p.fat).toBeCloseTo(100, 6);
  });

  it('replaces calories that disagree with the macros', () => {
    // Macros give 4*25 + 4*0 + 9*15 = 235 kcal, the model said 500.
    const { items, warnings } = checkAnalysis(
      analysis([item({ name: 'salmon', kcal_per_100g: 500, protein_g_per_100g: 25, carbs_g_per_100g: 0, fat_g_per_100g: 15 })]),
      makeId,
    );
    expect(items[0].per100g.kcal).toBe(235);
    expect(warnings[0]).toMatch(/used the macros/);
  });

  it('ignores small absolute gaps such as diet drinks', () => {
    const { items, warnings } = checkAnalysis(
      analysis([item({ name: 'diet cola', kcal_per_100g: 1, protein_g_per_100g: 0, carbs_g_per_100g: 0, fat_g_per_100g: 0 })]),
      makeId,
    );
    expect(warnings).toEqual([]);
    expect(items[0].per100g.kcal).toBe(1);
  });

  it('clamps negative numbers to zero', () => {
    const { items } = checkAnalysis(analysis([item({ fat_g_per_100g: -3 })]), makeId);
    expect(items[0].per100g.fat).toBe(0);
  });
});

describe('toResult', () => {
  it('returns no items when the input is not food', () => {
    const r = toResult({ is_food: false, title: '', items: [item()], notes: '' }, 'm', makeId);
    expect(r).toMatchObject({ isFood: false, title: 'Meal', items: [] });
  });
});

describe('parseModelText', () => {
  it('accepts valid JSON and rejects a wrong shape', () => {
    const good = JSON.stringify(analysis([item()]));
    expect(parseModelText(good).items).toHaveLength(1);
    expect(() => parseModelText('{"is_food": true}')).toThrow();
    expect(() => parseModelText('not json')).toThrow();
  });
});

describe('buildRequest', () => {
  it('sends the photo first and asks for structured output', () => {
    const req = buildRequest(
      { kind: 'photo', imageBase64: 'AAAA', mediaType: 'image/jpeg', hint: '  with ranch ' },
      { model: 'claude-opus-5-5', effort: 'medium' },
    );
    const content = req.messages[0].content;
    expect(content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg' } });
    expect(content[1]).toMatchObject({ type: 'text', text: expect.stringContaining('"with ranch"') });
    expect(req.output_config.format.type).toBe('json_schema');
    expect(req.output_config.effort).toBe('medium');
    expect((req.output_config.format.schema as { additionalProperties?: boolean }).additionalProperties).toBe(false);
  });

  it('builds a text-only request', () => {
    const req = buildRequest({ kind: 'text', text: ' two eggs and toast ' }, { model: 'm', effort: 'low' });
    expect(req.messages[0].content).toEqual([
      { type: 'text', text: 'Estimate the nutrition of this meal: "two eggs and toast"' },
    ]);
  });
});
