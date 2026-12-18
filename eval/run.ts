/**
 * Runs the app's photo analysis on the Nutrition5k test dishes and saves one line per dish.
 *
 *   npm run eval:run -- --model claude-opus-5-5 --mode batch
 *   npm run eval:run -- --model claude-haiku-5-5 --mode live --limit 50
 *   npm run eval:run -- --model google/gemini-3.1-flash-lite --limit 100
 *
 * A model id with a slash runs through OpenRouter (OPENROUTER_API_KEY), so any of its vision
 * models can be tested. Claude ids use ANTHROPIC_API_KEY when it is set, else OpenRouter.
 * Each photo is turned into the same JPEG the app uploads, and the request is built by the
 * same buildRequest() the server uses, so the test measures what ships.
 *
 * live:  one request per dish through the server's own code path. Records latency.
 * batch: the Message Batches API at half price, no latency. Claude API only; OpenRouter models
 *        always run live. A batch usually ends within an hour; if this process stops, rerun
 *        with --batch-id to collect the results.
 *
 * Reruns skip dishes already saved in the output file.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import Anthropic from '@anthropic-ai/sdk';
import sharp from 'sharp';

import { buildRequest, DEFAULT_MODEL, type Effort, type MealInput } from '../src/core/analysis';
import { sumItems, totalGrams } from '../src/core/nutrition';
import type { AnalysisResult } from '../src/core/types';
import { AnalysisError, readMessage, type Usage } from '../src/server/analyze';
import { createAnalyzer, resolveModel } from '../src/server/analyzer';
import { OPENROUTER_BASE_URL, OpenRouterError } from '../src/server/openrouter';
import type { Totals } from './metrics';
import type { Dish } from './nutrition5k';

const DATA = path.resolve('eval/data');
const RESULTS = path.resolve('eval/results');

const { values: args } = parseArgs({
  options: {
    model: { type: 'string', default: DEFAULT_MODEL },
    effort: { type: 'string' },
    mode: { type: 'string', default: 'batch' },
    limit: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    name: { type: 'string' },
    'batch-id': { type: 'string' },
    'poll-seconds': { type: 'string', default: '30' },
  },
});

/** One line of a results file. */
export type DishResult = {
  dishId: string;
  model: string;
  servedBy: string | null;
  effort: string;
  mode: 'live' | 'batch';
  ok: boolean;
  error: string | null;
  isFood: boolean;
  truth: Totals;
  predicted: Totals | null;
  items: { name: string; grams: number; kcal: number; confidence: string }[];
  ingredients: { name: string; grams: number }[];
  warnings: string[];
  usage: Usage | null;
  latencyMs: number | null;
  at: string;
};

const truthOf = (d: Dish): Totals => ({
  kcal: d.kcal,
  massG: d.massG,
  fatG: d.fatG,
  carbsG: d.carbsG,
  proteinG: d.proteinG,
});

function predictedOf(result: AnalysisResult): Totals {
  const n = sumItems(result.items);
  return { kcal: n.kcal, massG: totalGrams(result.items), fatG: n.fat, carbsG: n.carbs, proteinG: n.protein };
}

/** Same size and quality as the app's upload (src/lib/image.ts): long edge at most 1024 px, JPEG 0.75. */
async function photoInput(dishId: string): Promise<MealInput> {
  const jpeg = await sharp(path.join(DATA, 'images', `${dishId}.png`))
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 75 })
    .toBuffer();
  return { kind: 'photo', imageBase64: jpeg.toString('base64'), mediaType: 'image/jpeg' };
}

/** A fixed, spread-out order so that --limit takes a fair sample, not the first cafeteria's dishes. */
const order = (id: string) => createHash('sha256').update(id).digest('hex');

let counter = 0;
const makeId = () => `i${++counter}`;

function success(dish: Dish, base: Pick<DishResult, 'model' | 'effort' | 'mode'>, result: AnalysisResult, extra: Pick<DishResult, 'servedBy' | 'usage' | 'latencyMs'>): DishResult {
  return {
    dishId: dish.id,
    ...base,
    ...extra,
    ok: true,
    error: null,
    isFood: result.isFood,
    truth: truthOf(dish),
    predicted: predictedOf(result),
    items: result.items.map((item) => ({
      name: item.name,
      grams: item.grams,
      kcal: Math.round((item.per100g.kcal * item.grams) / 100),
      confidence: item.confidence,
    })),
    ingredients: dish.ingredients,
    warnings: result.warnings,
    at: new Date().toISOString(),
  };
}

function failure(dish: Dish, base: Pick<DishResult, 'model' | 'effort' | 'mode'>, error: string, usage: Usage | null = null): DishResult {
  return {
    dishId: dish.id,
    ...base,
    servedBy: null,
    ok: false,
    error,
    isFood: false,
    truth: truthOf(dish),
    predicted: null,
    items: [],
    ingredients: dish.ingredients,
    warnings: [],
    usage,
    latencyMs: null,
    at: new Date().toISOString(),
  };
}

const describe = (err: unknown) =>
  err instanceof AnalysisError
    ? `${err.code}: ${err.message}`
    : err instanceof OpenRouterError
      ? `openrouter_${err.status}: ${err.message}`
      : err instanceof Error
        ? `${err.name}: ${err.message}`
        : String(err);

const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

type OpenRouterModel = {
  id: string;
  architecture?: { input_modalities?: string[] };
  supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string };
  reasoning?: { supported_efforts?: string[] | null; default_effort?: string };
};

/** The public model list says whether a model takes images and structured output, and which efforts it accepts. */
async function openRouterModel(id: string): Promise<OpenRouterModel | null> {
  const base = process.env.OPENROUTER_BASE_URL || OPENROUTER_BASE_URL;
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/models`);
    if (!res.ok) return null;
    const { data } = (await res.json()) as { data: OpenRouterModel[] };
    return data.find((m) => m.id === id) ?? null;
  } catch {
    return null;
  }
}

/**
 * The effort to send: the one asked for (medium when none was), or the nearest one the model
 * accepts. Undefined means send none and let the model use its own default.
 */
function effortFor(info: OpenRouterModel | null, wanted: Effort | undefined): Effort | undefined {
  const target = wanted ?? 'medium';
  if (!info) return wanted;
  if (!info.reasoning) return undefined;
  const list = info.reasoning.supported_efforts;
  if (list === null) return target;
  if (!Array.isArray(list)) return undefined;
  const usable = EFFORTS.filter((e) => list.includes(e));
  if (!usable.length) return undefined;
  if (usable.includes(target)) return target;
  const want = EFFORTS.indexOf(target);
  // Nearest level; on a tie, the higher one.
  return [...usable].sort((a, b) => {
    const da = Math.abs(EFFORTS.indexOf(a) - want);
    const db = Math.abs(EFFORTS.indexOf(b) - want);
    return da - db || EFFORTS.indexOf(b) - EFFORTS.indexOf(a);
  })[0];
}

async function main() {
  const requested = args.model!;
  const keys = { anthropic: process.env.ANTHROPIC_API_KEY, openrouter: process.env.OPENROUTER_API_KEY };
  const target = resolveModel(requested, keys);
  if (!target) throw new Error(`No API key for ${requested}: set OPENROUTER_API_KEY${requested.includes('/') ? '' : ' or ANTHROPIC_API_KEY'}.`);
  const model = target.model;

  let effort = args.effort as Effort | undefined;
  let mode: 'live' | 'batch' = args.mode === 'live' ? 'live' : 'batch';
  let price: OpenRouterModel['pricing'] | undefined;
  if (target.provider === 'openrouter') {
    if (mode === 'batch') {
      console.log('OpenRouter models run live (one request per dish).');
      mode = 'live';
    }
    const info = await openRouterModel(model);
    if (!info) console.log(`Could not read ${model} from the OpenRouter model list; sending effort ${effort ?? 'none'}.`);
    if (info && !info.architecture?.input_modalities?.includes('image')) throw new Error(`${model} does not take images.`);
    if (info && !info.supported_parameters?.some((p) => p === 'response_format' || p === 'structured_outputs')) {
      throw new Error(`${model} does not support structured output.`);
    }
    effort = effortFor(info, effort ?? (model.startsWith('anthropic/') ? 'medium' : undefined));
    price = info?.pricing;
  } else {
    effort = effort ?? 'medium';
  }

  const effortLabel = effort ?? 'default';
  const name = args.name ?? `${model.replace(/[^a-zA-Z0-9.-]+/g, '_')}-${effortLabel}`;
  const out = path.join(RESULTS, `${name}.jsonl`);
  const metaFile = path.join(RESULTS, `${name}.meta.json`);
  const base = { model, effort: effortLabel, mode } as const;

  if (!existsSync(path.join(DATA, 'test.json'))) throw new Error('Run npm run eval:download first.');
  const all: Dish[] = JSON.parse(await readFile(path.join(DATA, 'test.json'), 'utf8'));
  all.sort((a, b) => order(a.id).localeCompare(order(b.id)));
  const wanted = args.limit ? all.slice(0, Number(args.limit)) : all;

  await mkdir(RESULTS, { recursive: true });
  const done = new Set<string>();
  if (existsSync(out)) {
    for (const line of (await readFile(out, 'utf8')).split('\n')) {
      if (line.trim()) done.add((JSON.parse(line) as DishResult).dishId);
    }
  }
  const todo = wanted.filter((d) => !done.has(d.id));
  console.log(`${name}: ${model} via ${target.provider}, effort ${effortLabel}; ${wanted.length} dishes, ${done.size} already saved, ${todo.length} to run (${mode})`);
  if (!todo.length && !args['batch-id']) return;

  const save = (r: DishResult) => appendFile(out, JSON.stringify(r) + '\n');

  if (mode === 'live') {
    await writeFile(metaFile, JSON.stringify({ name, model, provider: target.provider, effort: effortLabel, mode, price, startedAt: new Date().toISOString() }, null, 2));
    const analyzer = createAnalyzer({
      model: requested,
      effort,
      anthropicKey: keys.anthropic,
      openrouterKey: keys.openrouter,
      openrouterBaseURL: process.env.OPENROUTER_BASE_URL,
      timeoutMs: 120_000,
      maxRetries: 4,
      makeId,
    })!;
    let finished = 0;
    const queue = [...todo];
    async function worker() {
      for (let dish = queue.shift(); dish; dish = queue.shift()) {
        try {
          const outcome = await analyzer.analyze(await photoInput(dish.id));
          await save(success(dish, base, outcome.result, { servedBy: outcome.servedBy, usage: outcome.usage, latencyMs: outcome.latencyMs }));
        } catch (err) {
          await save(failure(dish, base, describe(err)));
        }
        finished += 1;
        if (finished % 25 === 0 || finished === todo.length) console.log(`${finished}/${todo.length}`);
      }
    }
    await Promise.all(Array.from({ length: Number(args.concurrency) }, worker));
    return;
  }

  const client = new Anthropic({ maxRetries: 4, timeout: 120_000 });
  // Batch mode.
  let batchId = args['batch-id'];
  if (!batchId) {
    const requests = [];
    for (const dish of todo) {
      requests.push({ custom_id: dish.id, params: buildRequest(await photoInput(dish.id), { model, effort: effort! }) });
    }
    const batch = await client.messages.batches.create({ requests });
    batchId = batch.id;
    await writeFile(metaFile, JSON.stringify({ name, model, provider: target.provider, effort: effortLabel, mode, batchId, dishes: todo.length, createdAt: new Date().toISOString() }, null, 2));
    console.log(`created ${batchId} with ${requests.length} requests`);
  }

  const pollMs = Number(args['poll-seconds']) * 1000;
  for (;;) {
    const batch = await client.messages.batches.retrieve(batchId);
    const c = batch.request_counts;
    console.log(`${new Date().toISOString()} ${batch.processing_status}: ${c.processing} processing, ${c.succeeded} succeeded, ${c.errored} errored`);
    if (batch.processing_status === 'ended') break;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }

  const byId = new Map(all.map((d) => [d.id, d]));
  let saved = 0;
  for await (const entry of await client.messages.batches.results(batchId)) {
    const dish = byId.get(entry.custom_id);
    if (!dish || done.has(dish.id)) continue;
    const r = entry.result;
    if (r.type === 'succeeded') {
      try {
        const { result, usage } = readMessage(r.message, makeId);
        await save(success(dish, base, result, { servedBy: r.message.model, usage, latencyMs: null }));
      } catch (err) {
        const u = r.message.usage;
        const usage = {
          inputTokens: u.input_tokens,
          outputTokens: u.output_tokens,
          cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
        };
        await save(failure(dish, base, describe(err), usage));
      }
    } else if (r.type === 'errored') {
      await save(failure(dish, base, `api_error: ${r.error.error.type}: ${r.error.error.message}`));
    } else {
      await save(failure(dish, base, r.type));
    }
    done.add(dish.id);
    saved += 1;
  }
  console.log(`saved ${saved} results to ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
