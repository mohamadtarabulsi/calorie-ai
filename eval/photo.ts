/**
 * Photo-only experiments: ways to lower the calorie error without asking the person anything.
 *
 *   npx tsx eval/photo.ts --split train --variant app --model google/gemini-3.1-flash-lite --sample 2
 *
 * --split train   A fixed sample of Nutrition5k training dishes (--limit, default 150). Choices
 *                 are made here, so the test dishes are only used to measure the final pick.
 * --split test    The 507 test dishes of eval/run.ts.
 *
 * Variants:
 *   app    The app's own request, unchanged (same as eval/run.ts). --sample 2, 3... asks again,
 *          to see how much averaging several answers to the same photo helps.
 *   steps  The app's request with a longer portion method in the system prompt: scale from the
 *          plate, area and height, density, and typical cooking fat.
 *   refs   Same-kitchen references: three weighed training dishes that look like the same food
 *          (found from the foods a first answer named) are shown with their weights and
 *          calories before the photo. Dishes photographed within 30 minutes of the one being
 *          estimated are left out, since they can be the same plate one ingredient apart.
 *   refs-weight  As refs, but each reference shows only its weighed total in grams: no calories
 *          and no ingredient amounts. This is what an app could keep from a person's own meals
 *          that they once weighed, so it tests "teach it your plates" for phone photos. Only possible where reference photos from the same plates
 *          and camera exist, so it is an upper bound for a cafeteria, not for phone photos.
 *
 * --library N    With a refs variant: draw references from a fixed set of only N training dishes
 *                (picked by hash, the same set for every dish), as if a person had weighed N meals.
 *                When fewer than three share a food word with the first answer, the rest of the
 *                three are filled from the set, as the app would.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import { SYSTEM_PROMPT, type Effort, type MealInput } from '../src/core/analysis';
import { sumItems, totalGrams } from '../src/core/nutrition';
import { AnalysisError, type Usage } from '../src/server/analyze';
import { buildOpenRouterRequest, createCompletion, OpenRouterError, readCompletion } from '../src/server/openrouter';
import { normalize } from './foods';
import type { Totals } from './metrics';
import { imageUrl, type Dish } from './nutrition5k';

const DATA = path.resolve('eval/data');
const OUT = path.resolve('eval/results/photo');
const VARIANTS = ['app', 'steps', 'refs', 'refs-weight'] as const;
type Variant = (typeof VARIANTS)[number];

const { values: args } = parseArgs({
  options: {
    split: { type: 'string', default: 'train' },
    variant: { type: 'string', default: 'app' },
    model: { type: 'string', default: 'google/gemini-3.1-flash-lite' },
    effort: { type: 'string' },
    sample: { type: 'string', default: '1' },
    limit: { type: 'string' },
    library: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    'dry-run': { type: 'boolean', default: false },
  },
});

// ---------- prompts ----------

export const STEPS_PROMPT = SYSTEM_PROMPT.replace(
  /Estimating portions from a photo:[\s\S]*?\n\nEstimating from a description:/,
  `Estimating portions from a photo. Work out each portion in this order before you give its grams:
1. Find the scale. A dinner plate is about 26 cm across, a side plate about 18 cm, a cereal bowl about 15 cm, a fork about 19 cm long, a can 12 cm tall.
2. For each food, judge the area it covers (in square centimeters, from the plate) and its average height or depth. Mounds are taller in the middle than at the edge.
3. Turn that volume into grams with a typical density: leafy greens 0.1 to 0.2 g per cubic centimeter, raw chopped vegetables about 0.5, cooked rice, grains and pasta about 0.8, beans, stews and mashed foods about 1.0, meat and fish about 1.05, bread about 0.3, cheese about 1.1.
4. Count discrete items (eggs, slices, nuggets, dumplings, meatballs) and use a typical weight for each.
5. Add the fat you cannot see. Sauteed, roasted or stir-fried food usually holds about 5 g of oil per 100 g of food; a dressed salad about 15 g of dressing per 100 g of greens. Leave it out only when the food is clearly steamed, boiled, raw or plain. List oil, butter, dressings and sauces as their own items.
6. Leave out plates, packaging, garnish you would not eat, and bones.

Estimating from a description:`,
);

const REFS_NOTE = `

Reference meals: the first photos in the message are other meals served on the same plates and photographed with the same camera, each weighed on a scale. Use them to judge the plate's size and how much food a given area holds. They are not the meal to estimate: estimate only the last photo, which can hold different foods.`;

// ---------- data ----------

const order = (id: string) => createHash('sha256').update(id).digest('hex');
const truthOf = (d: Dish): Totals => ({ kcal: d.kcal, massG: d.massG, fatG: d.fatG, carbsG: d.carbsG, proteinG: d.proteinG });

async function imageFile(dishId: string): Promise<string | null> {
  const test = path.join(DATA, 'images', `${dishId}.png`);
  if (existsSync(test)) return test;
  const dir = path.join(DATA, 'images-train');
  const file = path.join(dir, `${dishId}.png`);
  if (existsSync(file)) return file;
  const missing = path.join(dir, `${dishId}.missing`);
  if (existsSync(missing)) return null;
  await mkdir(dir, { recursive: true });
  const res = await fetch(imageUrl(dishId));
  if (!res.ok) {
    await writeFile(missing, String(res.status));
    return null;
  }
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

/** Same size and quality as the app's upload: long edge at most 1024 px, JPEG 0.75. */
async function jpeg(file: string): Promise<string> {
  const buf = await sharp(file).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer();
  return buf.toString('base64');
}

/** The training dishes used to make choices: a fixed spread-out sample that has photos. */
async function trainSample(train: Dish[], n: number): Promise<Dish[]> {
  const sorted = [...train].sort((a, b) => order(a.id).localeCompare(order(b.id)));
  const out: Dish[] = [];
  for (const d of sorted) {
    if (out.length >= n) break;
    if (await imageFile(d.id)) out.push(d);
  }
  return out;
}

// ---------- references ----------

const STOP = new Set(['and', 'with', 'of', 'in', 'on', 'the', 'a', 'cooked', 'raw', 'fresh', 'sliced', 'chopped', 'grilled', 'roasted', 'steamed', 'fried', 'baked', 'boiled', 'sauteed', 'mixed', 'plain', 'piece', 'pieces', 'slice', 'slices', 'portion', 'small', 'large', 'side']);
const words = (s: string) =>
  normalize(s)
    .replace(/[^a-z ]/g, ' ')
    .split(' ')
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter((w) => w.length > 2 && !STOP.has(w));

/**
 * Nutrition5k photographed many plates several times as they were built, one ingredient at a
 * time, and each step has its own dish id (the id is the photo's Unix time). A reference taken
 * within this window of the dish being estimated may be the same plate, so it is never used.
 */
export const SAME_PLATE_WINDOW_S = 30 * 60;
export const photoTime = (id: string) => Number(id.replace(/^dish_/, ''));

/** Training dishes with photos whose ingredients share the most words with the foods a first answer named. */
async function pickRefs(target: string, firstItems: string[], pool: Dish[], k: number, fill = false): Promise<Dish[]> {
  const want = new Set(firstItems.flatMap(words));
  if (!want.size && !fill) return [];
  const t = photoTime(target);
  const allowed = pool.filter((d) => Math.abs(photoTime(d.id) - t) > SAME_PLATE_WINDOW_S);
  const scored = allowed.map((d) => {
    const have = new Set(d.ingredients.filter((i) => i.grams >= 3).flatMap((i) => words(i.name)));
    let both = 0;
    for (const w of want) if (have.has(w)) both += 1;
    const union = want.size + have.size - both;
    return { d, score: union ? both / union : 0 };
  });
  scored.sort((a, b) => b.score - a.score || order(a.d.id).localeCompare(order(b.d.id)));
  const out: Dish[] = [];
  for (const s of scored) {
    if (out.length >= k || (s.score <= 0 && !fill)) break;
    if (await imageFile(s.d.id)) out.push(s.d);
  }
  return out;
}

function refCaption(d: Dish, i: number, weightOnly: boolean): string {
  if (weightOnly) return `Reference ${i + 1}, weighed: ${Math.round(d.massG)} g of food in total.`;
  const parts = d.ingredients
    .filter((x) => x.grams >= 1)
    .sort((a, b) => b.grams - a.grams)
    .map((x) => `${normalize(x.name)} ${Math.round(x.grams)} g`);
  return `Reference ${i + 1}, weighed: ${Math.round(d.massG)} g of food, ${Math.round(d.kcal)} kcal. Contents: ${parts.join(', ')}.`;
}

// ---------- running ----------

type Line = {
  dishId: string;
  split: string;
  variant: Variant;
  sample: number;
  model: string;
  effort: string;
  ok: boolean;
  error: string | null;
  truth: Totals;
  predicted: Totals | null;
  items: { name: string; grams: number; kcal: number }[];
  refs: string[];
  usage: Usage | null;
  latencyMs: number | null;
  at: string;
};

const describe = (err: unknown) =>
  err instanceof AnalysisError
    ? `${err.code}: ${err.message}`
    : err instanceof OpenRouterError
      ? `openrouter_${err.status}: ${err.message}`
      : err instanceof Error
        ? `${err.name}: ${err.message}`
        : String(err);

async function readLines(file: string): Promise<Map<string, { items: { name: string }[] }>> {
  const map = new Map<string, { items: { name: string }[] }>();
  if (!existsSync(file)) return map;
  for (const l of (await readFile(file, 'utf8')).split('\n')) {
    if (!l.trim()) continue;
    const r = JSON.parse(l) as { dishId: string; ok: boolean; items: { name: string }[] };
    if (r.ok) map.set(r.dishId, r);
  }
  return map;
}

async function main() {
  const split = args.split as 'train' | 'test';
  const variant = args.variant as Variant;
  if (!['train', 'test'].includes(split)) throw new Error('--split must be train or test');
  if (!VARIANTS.includes(variant)) throw new Error(`--variant must be one of: ${VARIANTS.join(', ')}`);
  const model = args.model!;
  const effort = (args.effort as Effort | undefined) ?? (model.startsWith('qwen/') ? undefined : 'medium');
  const sample = Number(args.sample);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key && !args['dry-run']) throw new Error('Set OPENROUTER_API_KEY.');

  const train: Dish[] = JSON.parse(await readFile(path.join(DATA, 'train.json'), 'utf8'));
  const test: Dish[] = JSON.parse(await readFile(path.join(DATA, 'test.json'), 'utf8'));
  const trainN = Number(args.limit ?? 150);
  const tuning = await trainSample(train, split === 'train' ? trainN : 150);
  let dishes: Dish[];
  if (split === 'train') dishes = tuning;
  else {
    dishes = [...test].sort((a, b) => order(a.id).localeCompare(order(b.id)));
    if (args.limit) dishes = dishes.slice(0, Number(args.limit));
  }

  // References come from training dishes outside the tuning sample, so no dish sees itself.
  const tuningIds = new Set(tuning.map((d) => d.id));
  let pool = train.filter((d) => !tuningIds.has(d.id));
  const library = args.library ? Number(args.library) : 0;
  if (library) {
    if (!variant.startsWith('refs')) throw new Error('--library only goes with a refs variant');
    const set: Dish[] = [];
    for (const d of [...pool].sort((a, b) => order(`library:${a.id}`).localeCompare(order(`library:${b.id}`)))) {
      if (set.length >= library) break;
      if (await imageFile(d.id)) set.push(d);
    }
    pool = set;
    console.log(`library: ${pool.length} dishes`);
  }
  const first =
    variant.startsWith('refs')
      ? await readLines(
          split === 'test'
            ? path.resolve('eval/results/google_gemini-3.1-flash-lite-medium.jsonl')
            : path.join(OUT, 'train', 'app-google_gemini-3.1-flash-lite-s1.jsonl'),
        )
      : new Map<string, { items: { name: string }[] }>();
  if (variant.startsWith('refs') && !first.size) throw new Error('refs needs the first answers: run the app variant with Flash Lite first.');

  const dir = path.join(OUT, split);
  await mkdir(dir, { recursive: true });
  const out = path.join(dir, `${variant}${variant.startsWith('refs') ? '30m' : ''}${library ? `-lib${library}` : ''}-${model.replace(/[^a-zA-Z0-9.-]+/g, '_')}${effort && effort !== 'medium' ? `-${effort}` : ''}-s${sample}.jsonl`);
  const done = new Set<string>();
  if (existsSync(out)) for (const l of (await readFile(out, 'utf8')).split('\n')) if (l.trim()) done.add((JSON.parse(l) as Line).dishId);
  const todo = dishes.filter((d) => !done.has(d.id));
  console.log(`${path.relative(process.cwd(), out)}: ${dishes.length} dishes, ${done.size} saved, ${todo.length} to run`);

  let counter = 0;
  const makeId = () => `i${++counter}`;
  const config = { apiKey: key ?? '', baseURL: process.env.OPENROUTER_BASE_URL || undefined, maxRetries: 4, timeoutMs: 120_000 };

  async function runDish(dish: Dish): Promise<Line> {
    const file = await imageFile(dish.id);
    if (!file) throw new Error('no photo');
    const input: MealInput = { kind: 'photo', imageBase64: await jpeg(file), mediaType: 'image/jpeg' };
    const body = buildOpenRouterRequest(input, { model, effort }) as unknown as { messages: { role: string; content: unknown }[] };
    let refs: Dish[] = [];
    if (variant === 'steps') body.messages[0].content = STEPS_PROMPT;
    if (variant.startsWith('refs')) {
      refs = await pickRefs(dish.id, (first.get(dish.id)?.items ?? []).map((i) => i.name), pool, 3, library > 0);
      const refContent = [];
      for (const [i, r] of refs.entries()) {
        const rf = await imageFile(r.id);
        if (!rf) continue;
        refContent.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${await jpeg(rf)}` } });
        refContent.push({ type: 'text', text: refCaption(r, i, variant === 'refs-weight') });
      }
      body.messages[0].content = SYSTEM_PROMPT + REFS_NOTE;
      const user = body.messages[1].content as unknown[];
      body.messages[1].content = [...refContent, { type: 'text', text: 'The meal to estimate:' }, ...user];
    }
    if (args['dry-run']) {
      console.log(JSON.stringify(body, (k, v) => (typeof v === 'string' && v.startsWith('data:image') ? '<image>' : v), 1).slice(0, 4000));
      process.exit(0);
    }
    const started = Date.now();
    const completion = await createCompletion(config, body as unknown as ReturnType<typeof buildOpenRouterRequest>);
    const latencyMs = Date.now() - started;
    const { result, usage } = readCompletion(completion, model, makeId);
    const n = sumItems(result.items);
    return {
      dishId: dish.id,
      split,
      variant,
      sample,
      model,
      effort: effort ?? 'default',
      ok: result.isFood,
      error: result.isFood ? null : 'not_food',
      truth: truthOf(dish),
      predicted: { kcal: n.kcal, massG: totalGrams(result.items), fatG: n.fat, carbsG: n.carbs, proteinG: n.protein },
      items: result.items.map((i) => ({ name: i.name, grams: i.grams, kcal: Math.round((i.per100g.kcal * i.grams) / 100) })),
      refs: refs.map((r) => r.id),
      usage,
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
        line = { dishId: dish.id, split, variant, sample, model, effort: effort ?? 'default', ok: false, error: describe(err), truth: truthOf(dish), predicted: null, items: [], refs: [], usage: null, latencyMs: null, at: new Date().toISOString() };
      }
      await appendFile(out, JSON.stringify(line) + '\n');
      finished += 1;
      if (finished % 50 === 0 || finished === todo.length) console.log(`${finished}/${todo.length}`);
    }
  }
  await Promise.all(Array.from({ length: Number(args.concurrency) }, worker));

  const lines = (await readFile(out, 'utf8')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as Line);
  const ok = lines.filter((l) => l.ok && l.predicted);
  const meanTruth = ok.reduce((s, l) => s + l.truth.kcal, 0) / ok.length;
  const mae = ok.reduce((s, l) => s + Math.abs(l.predicted!.kcal - l.truth.kcal), 0) / ok.length;
  const cost = lines.reduce((s, l) => s + (l.usage?.costUsd ?? 0), 0);
  console.log(`${ok.length}/${lines.length} answered; calorie MAE ${mae.toFixed(1)} kcal = ${((100 * mae) / meanTruth).toFixed(1)}% of the mean; cost $${cost.toFixed(4)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
