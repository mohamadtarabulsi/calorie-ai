/**
 * Experiments on how to lower the calorie error, run on the same Nutrition5k test dishes as
 * eval/run.ts. Each mode changes one thing about what the model is asked or told:
 *
 *   table             The model names each ingredient from a food table and guesses its grams;
 *                     calories come from the table, not from the model.
 *   told-ingredients  As table, but the person has said which ingredients are in the dish (the
 *                     dish's real ingredient list, in alphabetical order, without amounts).
 *   told-weight       The app's normal request, plus the dish's real total weight, as if the
 *                     person had put the plate on a kitchen scale.
 *   told-fats         The app's normal request, plus the oil, butter or dressing in the dish and
 *                     about how much (to the nearest 5 g), as if the person had answered one question.
 *
 *   npx tsx eval/improve.ts --mode table --limit 100
 *
 * The "told" modes use the dish's true values to stand in for a person's answer, so they show
 * the most that asking could gain, not what a hurried person would type.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import type { MealInput } from '../src/core/analysis';
import { plateWeightHint } from '../src/core/hints';
import { sumItems, totalGrams } from '../src/core/nutrition';
import { AnalysisError, type Usage } from '../src/server/analyze';
import { createAnalyzer } from '../src/server/analyzer';
import { buildOpenRouterRequest, createCompletion, extractJson, OpenRouterError } from '../src/server/openrouter';
import { ADDED_FAT, type Food, loadFoodTable, normalize } from './foods';
import type { Totals } from './metrics';
import type { Dish } from './nutrition5k';

const DATA = path.resolve('eval/data');
const OUT = path.resolve('eval/results/improve');
const MODES = ['table', 'told-ingredients', 'told-weight', 'told-fats'] as const;
type Mode = (typeof MODES)[number];

const { values: args } = parseArgs({
  options: {
    mode: { type: 'string' },
    model: { type: 'string', default: 'google/gemini-3.1-flash-lite' },
    effort: { type: 'string', default: 'medium' },
    limit: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
  },
});

// ---------- matching names to the food table ----------

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = ` ${s} `;
  for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1);
  return m;
}

function dice(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  let both = 0;
  let total = 0;
  for (const [k, v] of A) {
    both += Math.min(v, B.get(k) ?? 0);
    total += v;
  }
  for (const v of B.values()) total += v;
  return total ? (2 * both) / total : 0;
}

/** Exact name first, then the closest name if it is close enough; else no match. */
function lookup(table: Map<string, Food>, name: string): { food: Food | null; match: 'exact' | 'close' | 'none' } {
  const key = normalize(name);
  const exact = table.get(key);
  if (exact) return { food: exact, match: 'exact' };
  let best: Food | null = null;
  let score = 0;
  for (const food of table.values()) {
    const s = dice(key, food.name);
    if (s > score) {
      score = s;
      best = food;
    }
  }
  return score >= 0.75 ? { food: best, match: 'close' } : { food: null, match: 'none' };
}

// ---------- prompts ----------

const PORTION_TIPS = `Estimating portions from a photo:
- Use objects of known size for scale: a dinner plate is about 26 cm across, a side plate about 18 cm, a fork about 19 cm long, a can 12 cm tall.
- Think about depth as well as area. A heap of rice or pasta is heavier than it looks from above.
- Count discrete items (eggs, slices, nuggets, dumplings) when you can.
- Include cooking oil, butter, dressings and sauces when you can see them or the dish almost always has them.
- Leave out plates, packaging, garnish you would not eat, and bones.`;

function tableSystemPrompt(table: Food[]): string {
  return `You identify the ingredients of a meal and estimate how much of each is on the plate, for a calorie tracking app.

Every ingredient must be a name from the food table below, written exactly as it appears there. Pick the closest entry for each thing you see. Break mixed dishes into their parts: a salad into its greens, toppings and dressing; a stir fry into its vegetables, meat and oil. List each ingredient once, with its edible weight in grams.

${PORTION_TIPS}

If there is no food or drink, set is_food to false and return no items.

Food table:
${table.map((f) => f.name).join('\n')}`;
}

const TABLE_SCHEMA = {
  type: 'object',
  properties: {
    is_food: { type: 'boolean' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ingredient: { type: 'string', description: 'A name from the food table, exactly as written there' },
          grams: { type: 'number', description: 'Estimated edible weight on the plate, in grams' },
        },
        required: ['ingredient', 'grams'],
        additionalProperties: false,
      },
    },
  },
  required: ['is_food', 'items'],
  additionalProperties: false,
};

function fatsHint(dish: Dish): string {
  const fats = dish.ingredients.filter((i) => ADDED_FAT.test(normalize(i.name)) && i.grams > 0);
  if (!fats.length) return 'No oil, butter or dressing was added.';
  const parts = fats.map((i) => `${normalize(i.name)} about ${Math.max(5, Math.round(i.grams / 5) * 5)} g`);
  return `Added fats in this dish: ${parts.join(', ')}.`;
}

function ingredientsHint(dish: Dish): string {
  const names = [...new Set(dish.ingredients.map((i) => normalize(i.name)))].sort();
  return `The person says it contains exactly these ingredients: ${names.join(', ')}. List each of them once, with its weight in grams.`;
}

// ---------- running ----------

type Item = { name: string; ingredient: string | null; match: string; grams: number; kcal: number };

type Line = {
  dishId: string;
  mode: Mode;
  model: string;
  effort: string;
  ok: boolean;
  error: string | null;
  hint: string | null;
  truth: Totals;
  predicted: Totals | null;
  items: Item[];
  ingredients: Dish['ingredients'];
  usage: Usage | null;
  latencyMs: number | null;
  at: string;
};

const truthOf = (d: Dish): Totals => ({ kcal: d.kcal, massG: d.massG, fatG: d.fatG, carbsG: d.carbsG, proteinG: d.proteinG });

async function photo(dishId: string): Promise<{ imageBase64: string; mediaType: 'image/jpeg' }> {
  const jpeg = await sharp(path.join(DATA, 'images', `${dishId}.png`))
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 75 })
    .toBuffer();
  return { imageBase64: jpeg.toString('base64'), mediaType: 'image/jpeg' };
}

const describe = (err: unknown) =>
  err instanceof AnalysisError
    ? `${err.code}: ${err.message}`
    : err instanceof OpenRouterError
      ? `openrouter_${err.status}: ${err.message}`
      : err instanceof Error
        ? `${err.name}: ${err.message}`
        : String(err);

async function main() {
  const mode = args.mode as Mode;
  if (!MODES.includes(mode)) throw new Error(`--mode must be one of: ${MODES.join(', ')}`);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('Set OPENROUTER_API_KEY.');
  const model = args.model!;
  const effort = args.effort as 'low' | 'medium' | 'high';

  const tableList = await loadFoodTable(DATA);
  const table = new Map(tableList.map((f) => [f.name, f]));
  const system = tableSystemPrompt(tableList);

  const all: Dish[] = JSON.parse(await readFile(path.join(DATA, 'test.json'), 'utf8'));
  const order = (id: string) => createHash('sha256').update(id).digest('hex');
  all.sort((a, b) => order(a.id).localeCompare(order(b.id)));
  const wanted = args.limit ? all.slice(0, Number(args.limit)) : all;

  await mkdir(OUT, { recursive: true });
  const out = path.join(OUT, `${mode}-${model.replace(/[^a-zA-Z0-9.-]+/g, '_')}.jsonl`);
  const done = new Set<string>();
  if (existsSync(out)) {
    for (const line of (await readFile(out, 'utf8')).split('\n')) if (line.trim()) done.add((JSON.parse(line) as Line).dishId);
  }
  const todo = wanted.filter((d) => !done.has(d.id));
  console.log(`${mode} with ${model} (${effort}): ${wanted.length} dishes, ${done.size} saved, ${todo.length} to run`);

  let counter = 0;
  const makeId = () => `i${++counter}`;
  const baseURL = process.env.OPENROUTER_BASE_URL || undefined;
  const analyzer = createAnalyzer({ model, effort, openrouterKey: key, openrouterBaseURL: baseURL, timeoutMs: 120_000, maxRetries: 4, makeId })!;
  const config = { apiKey: key, baseURL, maxRetries: 4, timeoutMs: 120_000 };

  async function runDish(dish: Dish): Promise<Line> {
    const base = { dishId: dish.id, mode, model, effort, truth: truthOf(dish), ingredients: dish.ingredients };
    const img = await photo(dish.id);

    if (mode === 'told-weight' || mode === 'told-fats') {
      const hint =
        mode === 'told-weight' ? plateWeightHint(dish.massG) : fatsHint(dish);
      const input: MealInput = { kind: 'photo', ...img, hint };
      const r = await analyzer.analyze(input);
      const n = sumItems(r.result.items);
      return {
        ...base,
        ok: true,
        error: null,
        hint,
        predicted: { kcal: n.kcal, massG: totalGrams(r.result.items), fatG: n.fat, carbsG: n.carbs, proteinG: n.protein },
        items: r.result.items.map((i) => ({ name: i.name, ingredient: null, match: 'model', grams: i.grams, kcal: Math.round((i.per100g.kcal * i.grams) / 100) })),
        usage: r.usage,
        latencyMs: r.latencyMs,
        at: new Date().toISOString(),
      };
    }

    const hint = mode === 'told-ingredients' ? ingredientsHint(dish) : null;
    const text = hint ? `Estimate the amount of each ingredient in this meal. ${hint}` : 'List the ingredients of this meal and their weights.';
    const body = {
      model,
      max_tokens: 16000,
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.imageBase64}` } },
            { type: 'text', text },
          ],
        },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'ingredients', strict: true, schema: TABLE_SCHEMA } },
      reasoning: { effort, exclude: true },
      provider: { require_parameters: true },
    } as unknown as ReturnType<typeof buildOpenRouterRequest>;

    const started = Date.now();
    const completion = await createCompletion(config, body);
    const latencyMs = Date.now() - started;
    const choice = completion.choices?.[0];
    const content = choice?.message?.content;
    if (!content) throw new AnalysisError(`No answer (${choice?.finish_reason ?? completion.error?.message ?? 'empty'}).`, 'bad_output');
    const parsed = JSON.parse(extractJson(content)) as { is_food: boolean; items: { ingredient: string; grams: number }[] };

    const items: Item[] = [];
    const total = { kcal: 0, massG: 0, fatG: 0, carbsG: 0, proteinG: 0 };
    for (const it of parsed.items ?? []) {
      const grams = Math.max(0, Math.min(2500, Number(it.grams) || 0));
      const { food, match } = lookup(table, it.ingredient);
      const kcal = food ? food.kcal * grams : 0;
      items.push({ name: it.ingredient, ingredient: food?.name ?? null, match, grams, kcal: Math.round(kcal) });
      if (!food) continue;
      total.kcal += kcal;
      total.massG += grams;
      total.fatG += food.fat * grams;
      total.carbsG += food.carbs * grams;
      total.proteinG += food.protein * grams;
    }
    const u = completion.usage ?? {};
    return {
      ...base,
      ok: true,
      error: null,
      hint,
      predicted: total,
      items,
      usage: {
        inputTokens: u.prompt_tokens ?? 0,
        outputTokens: u.completion_tokens ?? 0,
        cacheReadTokens: u.prompt_tokens_details?.cached_tokens ?? 0,
        cacheWriteTokens: u.prompt_tokens_details?.cache_write_tokens ?? 0,
        ...(typeof u.cost === 'number' ? { costUsd: u.cost } : {}),
      },
      latencyMs,
      at: new Date().toISOString(),
    };
  }

  let finished = 0;
  const queue = [...todo];
  async function worker() {
    for (let dish = queue.shift(); dish; dish = queue.shift()) {
      let line: Line;
      try {
        line = await runDish(dish);
      } catch (err) {
        line = {
          dishId: dish.id,
          mode,
          model,
          effort,
          ok: false,
          error: describe(err),
          hint: null,
          truth: truthOf(dish),
          predicted: null,
          items: [],
          ingredients: dish.ingredients,
          usage: null,
          latencyMs: null,
          at: new Date().toISOString(),
        };
      }
      await appendFile(out, JSON.stringify(line) + '\n');
      finished += 1;
      if (finished % 50 === 0 || finished === todo.length) console.log(`${finished}/${todo.length}`);
    }
  }
  await Promise.all(Array.from({ length: Number(args.concurrency) }, worker));

  // Short summary of everything saved for this mode and model.
  const lines = (await readFile(out, 'utf8'))
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Line)
    .filter((l) => wanted.some((d) => d.id === l.dishId));
  const ok = lines.filter((l) => l.ok && l.predicted);
  const meanTruth = ok.reduce((s, l) => s + l.truth.kcal, 0) / ok.length;
  const mae = ok.reduce((s, l) => s + Math.abs(l.predicted!.kcal - l.truth.kcal), 0) / ok.length;
  const cost = lines.reduce((s, l) => s + (l.usage?.costUsd ?? 0), 0);
  const unmatched = ok.reduce((s, l) => s + l.items.filter((i) => i.match === 'none').length, 0);
  console.log(
    `${mode}: ${ok.length}/${lines.length} answered; calorie MAE ${mae.toFixed(1)} kcal = ${((100 * mae) / meanTruth).toFixed(1)}% of the mean; ` +
      `${unmatched} unmatched names; cost $${cost.toFixed(4)}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
