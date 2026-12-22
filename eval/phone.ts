/**
 * The app's own request on phone photos of weighed food, to see how it does outside the
 * Nutrition5k cafeteria.
 *
 *   npx tsx eval/phone.ts --set nvr --model google/gemini-3.1-flash-lite
 *   npx tsx eval/phone.ts --set fpb --model qwen/qwen3.8-flash --effort low
 *
 * --set nvr   NutritionVerse-Real (Tai et al., 2023; CC BY-NC-SA 4.0): 889 iPhone photos of 251
 *             weighed meals from random angles, with calories and macros. Download it from
 *             kaggle.com/datasets/nutritionverse/nutritionverse-real and unzip it into
 *             eval/data/phone/nvr (or pass --dir).
 * --set fpb   Food Portion Benchmark (Sanatbyek et al., 2025; CC BY-NC 4.0): Central Asian food,
 *             weighed, no calories. One phone photo for every food and portion size, picked by
 *             hash and listed in eval/phone-fpb.json. Photos download on the first run.
 * --set ecu   ECUSTFD (Liang & Li, 2017): single foods, mostly fruit and buns, next to a coin,
 *             weighed. One photo for every object, listed in eval/phone-ecu.json.
 * --set ace   ACETADA (Coburn et al., 2025; CC BY-NC 4.0): 806 meals that 152 adults in Perth
 *             ate over three days, every item weighed to 0.1 g before and after, photographed on
 *             phones. The photo taken before eating is scored against the food served. Download
 *             ACETADA-release.zip from skynet.ecn.purdue.edu/~coburn6/ACETADA, unzip it and
 *             pass --dir. Answers are saved without participant ids, times or places.
 *
 * Photos stay out of the repo. Answers go to eval/results/phone/<set>/ and a rerun picks up
 * where the last one stopped.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import type { Effort, MealInput } from '../src/core/analysis';
import { sumItems, totalGrams } from '../src/core/nutrition';
import { AnalysisError } from '../src/server/analyze';
import { buildOpenRouterRequest, createCompletion, OpenRouterError, readCompletion } from '../src/server/openrouter';

const { values: args } = parseArgs({
  options: {
    set: { type: 'string', default: 'nvr' },
    dir: { type: 'string' },
    model: { type: 'string', default: 'google/gemini-3.1-flash-lite' },
    effort: { type: 'string' },
    'per-meal': { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    'list-only': { type: 'boolean', default: false },
  },
});

const FPB = 'https://huggingface.co/datasets/issai/Food_Portion_Benchmark/resolve/main/';
const order = (id: string) => createHash('sha256').update(id).digest('hex');

type Truth = { kcal: number | null; massG: number; fatG: number | null; carbsG: number | null; proteinG: number | null };
type Photo = { id: string; meal: string; file: string; truth: Truth; foods: { name: string; grams: number }[] };

/** Rows of a CSV as objects. Handles quoted cells, which some food names need. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      rows[rows.length - 1].push(cell.trim());
      cell = '';
      if (c === '\n') rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell.trim());
  const [head, ...body] = rows;
  return body.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

async function find(dir: string, test: (name: string) => boolean): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await find(full, test)));
    else if (test(e.name)) out.push(full);
  }
  return out;
}

async function nutritionVerse(dir: string): Promise<Photo[]> {
  const [meta] = await find(dir, (n) => n === 'nutritionverse_dish_metadata3.csv');
  if (!meta) throw new Error(`No nutritionverse_dish_metadata3.csv under ${dir}`);
  const dishes = new Map(parseCsv(await readFile(meta, 'utf8')).map((r) => [String(Number(r.dish_id)), r]));
  const photos: Photo[] = [];
  for (const file of await find(dir, (n) => /^dish_\d+_.*\.jpe?g$/i.test(n))) {
    const id = path.basename(file).replace(/\.jpe?g$/i, '');
    const meal = id.match(/^dish_(\d+)_/)![1];
    const r = dishes.get(String(Number(meal)));
    if (!r || !(Number(r.total_food_weight) > 0)) continue;
    const foods = Object.keys(r)
      .filter((k) => k.startsWith('food_item_type_') && r[k])
      .map((k) => ({ name: r[k], grams: Number(r[k.replace('food_item_type_', 'food_weight_g_')]) || 0 }));
    photos.push({
      id,
      meal,
      file,
      truth: { kcal: Number(r.total_calories), massG: Number(r.total_food_weight), fatG: Number(r.total_fats), carbsG: Number(r.total_carbohydrates), proteinG: Number(r.total_protein) },
      foods,
    });
  }
  return photos;
}

/**
 * The set gives the energy eaten; the photo shows the food served. Each item's energy is scaled
 * by served over eaten grams. Rows whose served energy can't be known are left out: impossible
 * weights, food that came back untouched, and photos that two rows share.
 */
async function acetada(dir: string): Promise<Photo[]> {
  const [csv] = await find(dir, (n) => n === 'ACETADA-HF-dataset.csv');
  if (!csv) throw new Error(`No ACETADA-HF-dataset.csv under ${dir}`);
  const rows = parseCsv(await readFile(csv, 'utf8'));
  const files = new Map((await find(dir, (n) => /\.jpe?g$/i.test(n))).map((f) => [path.basename(f), f]));
  const uses = new Map<string, number>();
  for (const r of rows) uses.set(r.before_filename, (uses.get(r.before_filename) ?? 0) + 1);
  const people = [...new Set(rows.map((r) => r.participant_id))].sort((a, b) => order(a).localeCompare(order(b)));
  const left = { shared: 0, weights: 0, untouched: 0, photo: 0 };
  const photos: Photo[] = [];
  rows.sort((a, b) => order(a.before_filename + a.total_kcal).localeCompare(order(b.before_filename + b.total_kcal)));
  rows.forEach((r, n) => {
    const file = files.get(path.basename(r.before_filename));
    if (!file) return void (left.photo += 1);
    if (uses.get(r.before_filename)! > 1) return void (left.shared += 1);
    const items = Array.from({ length: 15 }, (_, i) => `food_item_${i + 1}_`)
      .filter((k) => r[`${k}name`])
      .map((k) => {
        const v = (name: string) => Number(r[k + name]) || 0;
        return { name: r[`${k}name`], served: v('before_portion_g'), after: v('after_portion_g'), eaten: v('consumed_g'), kcal: v('energy_kcal'), fat: v('fat_g'), carbs: v('carbs_g'), protein: v('protein_g') };
      });
    if (!items.length || items.some((i) => !(i.served > 0) || i.after < -1)) return void (left.weights += 1);
    const water = (name: string) => /^(water|ice)\b/i.test(name);
    if (items.some((i) => !water(i.name) && i.eaten < 0.05 * i.served)) return void (left.untouched += 1);
    const total = (key: 'kcal' | 'fat' | 'carbs' | 'protein') => items.reduce((s, i) => s + (i.eaten > 0 ? (i[key] * i.served) / i.eaten : 0), 0);
    const round = (x: number) => Math.round(x * 10) / 10;
    photos.push({
      id: `ace-${n + 1}`,
      meal: `person-${people.indexOf(r.participant_id) + 1}`,
      file,
      // Plain water weighs a lot and has no energy, so the weight is of everything else.
      truth: { kcal: round(total('kcal')), massG: round(items.reduce((s, i) => s + (water(i.name) ? 0 : i.served), 0)), fatG: round(total('fat')), carbsG: round(total('carbs')), proteinG: round(total('protein')) },
      foods: items.map((i) => ({ name: i.name, grams: i.served })),
    });
  });
  const usable = photos.filter((p) => p.truth.massG > 0 && p.truth.kcal! > 0);
  console.log(`ACETADA: ${rows.length} rows, left out ${JSON.stringify({ ...left, onlyWater: photos.length - usable.length })}`);
  return usable;
}

async function download(url: string, file: string): Promise<void> {
  if (existsSync(file)) return;
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url).catch(() => null);
    if (res?.ok) {
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      return;
    }
    if (attempt >= 4 || (res && res.status !== 429 && res.status < 500)) throw new Error(`${res?.status ?? 'no answer'} for ${url}`);
    await new Promise((r) => setTimeout(r, 5_000 * (attempt + 1)));
  }
}

async function foodPortions(dir: string): Promise<Photo[]> {
  await mkdir(dir, { recursive: true });
  const list: { meal: string; image: string }[] = JSON.parse(await readFile(path.resolve('eval/phone-fpb.json'), 'utf8'));
  await download(`${FPB}FPB_Dataset/RGB/data.yaml`, path.join(dir, 'data.yaml'));
  const names = [...(await readFile(path.join(dir, 'data.yaml'), 'utf8')).match(/names:\s*\[([\s\S]*?)\]/)![1].matchAll(/'([^']+)'/g)].map((m) => m[1].replace(/_/g, ' '));
  const photos: Photo[] = [];
  const queue = [...list];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const id = path.basename(p.image, '.jpg');
        const file = path.join(dir, `${id}.jpg`);
        const label = path.join(dir, `${id}.txt`);
        await download(FPB + p.image, file);
        await download(FPB + p.image.replace('/images/', '/labels/').replace(/\.jpg$/, '.txt'), label);
        const foods = (await readFile(label, 'utf8'))
          .split('\n')
          .map((l) => l.trim().split(/\s+/))
          .filter((l) => l.length >= 6)
          .map((l) => ({ name: names[Number(l[0])] ?? l[0], grams: Number(l[5]) }));
        // -1 marks a food on the plate that wasn't weighed, so the total isn't known.
        if (!foods.length || foods.some((f) => !(f.grams > 0))) continue;
        const massG = foods.reduce((s, f) => s + f.grams, 0);
        photos.push({ id, meal: p.meal, file, truth: { kcal: null, massG, fatG: null, carbsG: null, proteinG: null }, foods });
      }
    }),
  );
  return photos;
}

async function singleFoods(dir: string): Promise<Photo[]> {
  await mkdir(dir, { recursive: true });
  const { revision, photos }: { revision: string; photos: { meal: string; image: string; foods: [string, number][] }[] } = JSON.parse(await readFile(path.resolve('eval/phone-ecu.json'), 'utf8'));
  const out: Photo[] = [];
  for (const p of photos) {
    const file = path.join(dir, path.basename(p.image));
    await download(`https://raw.githubusercontent.com/Liang-yc/ECUSTFD-resized-/${revision}/${encodeURI(p.image)}`, file);
    const foods = p.foods.map(([name, grams]) => ({ name, grams }));
    out.push({ id: path.basename(p.image, '.JPG'), meal: p.meal, file, truth: { kcal: null, massG: foods.reduce((s, f) => s + f.grams, 0), fatG: null, carbsG: null, proteinG: null }, foods });
  }
  return out;
}

/** Same size and quality as the app's upload: long edge at most 1024 px, JPEG 0.75. */
async function jpeg(file: string): Promise<string> {
  const buf = await sharp(file).rotate().resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer();
  return buf.toString('base64');
}

const describe = (err: unknown) =>
  err instanceof AnalysisError ? `${err.code}: ${err.message}` : err instanceof OpenRouterError ? `openrouter_${err.status}: ${err.message}` : String(err);

async function main() {
  const set = args.set!;
  const loaders: Record<string, (dir: string) => Promise<Photo[]>> = { nvr: nutritionVerse, fpb: foodPortions, ecu: singleFoods, ace: acetada };
  if (!loaders[set]) throw new Error(`--set must be one of: ${Object.keys(loaders).join(', ')}`);
  const dir = path.resolve(args.dir ?? path.join('eval/data/phone', set));
  let photos = await loaders[set](dir);
  photos.sort((a, b) => order(a.id).localeCompare(order(b.id)));
  if (args['per-meal']) {
    const seen = new Map<string, number>();
    photos = photos.filter((p) => {
      const n = (seen.get(p.meal) ?? 0) + 1;
      seen.set(p.meal, n);
      return n <= Number(args['per-meal']);
    });
  }
  const model = args.model!;
  const effort = (args.effort as Effort | undefined) ?? (model.startsWith('qwen/') ? undefined : 'medium');
  const mean = (f: (p: Photo) => number) => photos.reduce((s, p) => s + f(p), 0) / photos.length;
  const hasKcal = photos.every((p) => p.truth.kcal !== null);
  console.log(`${set}: ${photos.length} photos of ${new Set(photos.map((p) => p.meal)).size} ${set === 'ace' ? 'people' : 'meals'}, ${mean((p) => p.truth.massG).toFixed(0)} g on average${hasKcal ? `, ${mean((p) => p.truth.kcal!).toFixed(0)} kcal` : ''}`);
  if (args['list-only']) return;

  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('Set OPENROUTER_API_KEY.');
  const outDir = path.resolve('eval/results/phone', set);
  await mkdir(outDir, { recursive: true });
  const out = path.join(outDir, `${model.replace(/[^a-zA-Z0-9.-]+/g, '_')}-${effort ?? 'default'}.jsonl`);
  const read = async () => (existsSync(out) ? (await readFile(out, 'utf8')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);
  const done = new Set((await read()).map((l) => l.photo));
  const todo = photos.filter((p) => !done.has(p.id));
  console.log(`${path.relative(process.cwd(), out)}: ${done.size} saved, ${todo.length} to run`);

  let ids = 0;
  let finished = 0;
  let stop = false;
  const config = { apiKey: key, baseURL: process.env.OPENROUTER_BASE_URL || undefined, maxRetries: 4, timeoutMs: 120_000 };
  const total = todo.length;
  async function worker() {
    for (let p = todo.shift(); p && !stop; p = todo.shift()) {
      const base = { set, photo: p.id, meal: p.meal, model, effort: effort ?? 'default', truth: p.truth, foods: p.foods };
      let line: object;
      try {
        const input: MealInput = { kind: 'photo', imageBase64: await jpeg(p.file), mediaType: 'image/jpeg' };
        const started = Date.now();
        const completion = await createCompletion(config, buildOpenRouterRequest(input, { model, effort }));
        const latencyMs = Date.now() - started;
        const { result, usage } = readCompletion(completion, model, () => `i${++ids}`);
        const n = sumItems(result.items);
        line = {
          ...base,
          ok: result.isFood,
          error: result.isFood ? null : 'not_food',
          predicted: { kcal: n.kcal, massG: totalGrams(result.items), fatG: n.fat, carbsG: n.carbs, proteinG: n.protein },
          items: result.items.map((i) => ({ name: i.name, grams: i.grams, kcal: Math.round((i.per100g.kcal * i.grams) / 100), confidence: i.confidence })),
          usage,
          latencyMs,
        };
      } catch (err) {
        if (err instanceof OpenRouterError && err.status === 402) {
          stop = true;
          console.log('Out of credit: stopped. A rerun carries on from here.');
          return;
        }
        line = { ...base, ok: false, error: describe(err), predicted: null, items: [], usage: null, latencyMs: null };
      }
      await appendFile(out, JSON.stringify(line) + '\n');
      finished += 1;
      if (finished % 50 === 0 || finished === total) console.log(`${finished}/${total}`);
    }
  }
  await Promise.all(Array.from({ length: Number(args.concurrency) }, worker));

  const lines = await read();
  const ok = lines.filter((l) => l.ok && l.predicted);
  const pct = (k: 'kcal' | 'massG') => (100 * ok.reduce((s, l) => s + Math.abs(l.predicted[k] - l.truth[k]), 0)) / ok.reduce((s, l) => s + l.truth[k], 0);
  const cost = lines.reduce((s, l) => s + (l.usage?.costUsd ?? 0), 0);
  console.log(`${ok.length}/${lines.length} answered; weight error ${pct('massG').toFixed(1)}%${hasKcal ? `, calorie error ${pct('kcal').toFixed(1)}%` : ''} of the mean; cost $${cost.toFixed(4)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
