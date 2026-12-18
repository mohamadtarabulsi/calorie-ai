/**
 * The tables behind eval/ACCURACY.md, recomputed from the per-dish results saved in eval/results
 * and eval/results/improve. Makes no model calls and costs nothing.
 *
 *   npm run eval:accuracy      # writes eval/results/accuracy.md
 *
 * The plate-weight combinations use Nutrition5k's food table (downloaded on first use, about
 * 30 KB). The "no photo" row also needs the training dishes from npm run eval:download.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ADDED_FAT, loadFoodTable, normalize } from './foods';
import { mean, median, MIN_KCAL_FOR_PERCENT, mulberry32, quantile, type Field, type Totals } from './metrics';
import type { Dish } from './nutrition5k';

const DATA = path.resolve('eval/data');
const RESULTS = path.resolve('eval/results');
const OUT = path.join(RESULTS, 'accuracy.md');

type Item = { name: string; ingredient?: string | null; grams: number; kcal: number };
type Line = {
  dishId: string;
  ok: boolean;
  truth: Totals;
  predicted: Totals | null;
  items?: Item[];
  ingredients: { name: string; grams: number }[];
  usage?: { costUsd?: number } | null;
  latencyMs?: number | null;
};

const BASE = [
  ['google_gemini-3.1-flash-lite-medium', 'Gemini 3.1 Flash Lite (default)'],
  ['google_gemini-3.8-flash-medium', 'Gemini 3.8 Flash'],
  ['qwen_qwen3.8-flash-default', 'Qwen3.8 Flash'],
  ['openai_gpt-6-luna-medium', 'GPT-6 Luna'],
  ['mistralai_mistral-5-flash-high', 'Mistral 5 Flash'],
  ['anthropic_claude-haiku-5.5-medium', 'Claude Haiku 5.5'],
  ['anthropic_claude-opus-5.5-medium', 'Claude Opus 5.5'],
] as const;
const FULL_RUNS = BASE.slice(0, 6);
const FL = 'google_gemini-3.1-flash-lite-medium';
const OPUS = 'anthropic_claude-opus-5.5-medium';

const EXPERIMENTS = [
  [FL, 'Photo only (the app before this change)'],
  ['improve/table-google_gemini-3.1-flash-lite', 'Model picks foods from the food table, the table gives calories'],
  ['improve/told-fats-google_gemini-3.1-flash-lite', 'Person says how much oil, butter or dressing went in'],
  ['improve/told-weight-google_gemini-3.1-flash-lite', 'Person says what the food weighs'],
  ['improve/told-ingredients-google_gemini-3.1-flash-lite', 'Person lists every ingredient, without amounts'],
] as const;

const SIZE_BANDS = [
  { label: 'Under 150 kcal', min: 0, max: 150 },
  { label: '150 to 400', min: 150, max: 400 },
  { label: '400 to 700', min: 400, max: 700 },
  { label: '700 and over', min: 700, max: Infinity },
];

// ---------- loading ----------

async function load(name: string): Promise<Map<string, Line>> {
  const out = new Map<string, Line>();
  const text = await readFile(path.join(RESULTS, `${name}.jsonl`), 'utf8');
  for (const l of text.split('\n')) {
    if (!l.trim()) continue;
    const d = JSON.parse(l) as Line;
    out.set(d.dishId, d); // a rerun appends; the last line for a dish wins
  }
  return out;
}

// ---------- formatting ----------

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const pct = (x: number) => (Number.isFinite(x) ? `${x.toFixed(1)}%` : 'n/a');
const pct0 = (x: number) => (Number.isFinite(x) ? `${Math.round(x)}%` : 'n/a');
const signed = (x: number) => (Number.isFinite(x) ? `${x > 0 ? '+' : ''}${x.toFixed(1)}%` : 'n/a');
const kcal0 = (x: number) => (Number.isFinite(x) ? `${Math.round(x)}` : 'n/a');

function table(head: string[], rows: (string | number)[][], right = head.map((_, i) => i > 0)): string {
  const sep = head.map((_, i) => (right[i] ? '---:' : '---'));
  return [head, sep, ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
}

async function main() {
  const runs = new Map<string, Map<string, Line>>();
  for (const [name] of [...BASE, ...EXPERIMENTS]) if (!runs.has(name)) runs.set(name, await load(name));

  // The 507 test dishes, with their weighed truth and ingredients, from the default model's run.
  const dishes = [...runs.get(FL)!.values()];
  const truth = dishes.map((d) => d.truth);
  const t = truth.map((x) => x.kcal);
  const tm = truth.map((x) => x.massG);
  const N = dishes.length;
  const all = (_: number) => true;

  const pred = (run: string, field: Field = 'kcal'): number[] => {
    const r = runs.get(run)!;
    return dishes.map((d) => {
      const line = r.get(d.dishId);
      return line?.ok && line.predicted ? line.predicted[field] : NaN;
    });
  };

  function stats(p: number[], keep: (i: number) => boolean = all) {
    const idx = [...Array(N).keys()].filter((i) => keep(i) && Number.isFinite(p[i]));
    const err = idx.map((i) => p[i] - t[i]);
    const meanT = mean(idx.map((i) => t[i]));
    const abs = err.map(Math.abs);
    const pctIdx = idx.filter((i) => t[i] >= MIN_KCAL_FOR_PERCENT);
    const ape = pctIdx.map((i) => (100 * Math.abs(p[i] - t[i])) / t[i]);
    const share = (f: (a: number) => boolean) => (100 * ape.filter(f).length) / ape.length;
    return {
      n: idx.length,
      maeKcal: mean(abs),
      maePct: (100 * mean(abs)) / meanT,
      within10: share((a) => a <= 10),
      within20: share((a) => a <= 20),
      off50: share((a) => a > 50),
      medianApe: median(ape),
      mape: mean(ape),
      under: (100 * pctIdx.filter((i) => p[i] < t[i]).length) / pctIdx.length,
      bias: (100 * mean(err)) / meanT,
      avgUnder: mean(err.filter((e) => e < 0).map((e) => -e)),
      avgOver: mean(err.filter((e) => e > 0)),
    };
  }
  type Stats = ReturnType<typeof stats>;

  function fieldBias(run: string, field: Field, keep: (i: number) => boolean = all): number {
    const p = pred(run, field);
    const idx = [...Array(N).keys()].filter((i) => keep(i) && Number.isFinite(p[i]));
    return (100 * mean(idx.map((i) => p[i] - truth[i][field]))) / mean(idx.map((i) => truth[i][field]));
  }

  const statRow = (label: string, s: Stats) => [
    label,
    s.n,
    `${f1(s.maeKcal)} kcal`,
    pct(s.maePct),
    pct(s.within10),
    pct(s.within20),
    pct(s.off50),
    pct(s.medianApe),
    pct(s.under),
    signed(s.bias),
    kcal0(s.avgUnder),
    kcal0(s.avgOver),
  ];
  const STAT_HEAD = ['Run', 'Dishes', 'Calorie MAE', '% of mean', 'Within 10%', 'Within 20%', 'Off by over 50%', 'Median miss', 'Too low', 'Bias', 'Avg miss when low (kcal)', 'Avg miss when high (kcal)'];

  const md: string[] = [];
  md.push('# Accuracy tables', '');
  md.push(
    'Written by `npm run eval:accuracy` from the per-dish results in this folder. The write-up is [eval/ACCURACY.md](../ACCURACY.md). ' +
      `Percent-per-dish columns (within, off by, median miss, too low) leave out dishes under ${MIN_KCAL_FOR_PERCENT} kcal; MAE and bias use every answered dish.`,
    '',
  );
  md.push(`Test dishes: ${N}. Mean weighed calories ${Math.round(mean(t))} kcal, mean weight ${Math.round(mean(tm))} g.`, '');

  // ---------- every model, photo only ----------
  md.push('## Hit and miss by model (photo only)', '');
  const best3 = dishes.map((_, i) => {
    const xs = [pred(FL)[i], pred('openai_gpt-6-luna-medium')[i], pred('qwen_qwen3.8-flash-default')[i]].filter(Number.isFinite);
    return xs.length ? mean(xs) : NaN;
  });
  const modelRows = BASE.map(([run, label]) => statRow(label, stats(pred(run))));
  modelRows.push(statRow('Average of Flash Lite, GPT-6 Luna and Qwen', stats(best3)));
  md.push(table(STAT_HEAD, modelRows), '');

  // ---------- Opus on its 100 dishes ----------
  const opus = runs.get(OPUS)!;
  const inOpus = (i: number) => opus.has(dishes[i].dishId);
  md.push(`## The same ${dishes.filter((_, i) => inOpus(i)).length} dishes as Claude Opus 5.5`, '');
  md.push(
    table(STAT_HEAD, [
      statRow('Claude Opus 5.5', stats(pred(OPUS), inOpus)),
      statRow('Gemini 3.8 Flash', stats(pred('google_gemini-3.8-flash-medium'), inOpus)),
      statRow('Gemini 3.1 Flash Lite', stats(pred(FL), inOpus)),
      statRow('Flash Lite + food weight', stats(pred('improve/told-weight-google_gemini-3.1-flash-lite'), inOpus)),
    ]),
    '',
  );
  {
    const idx = [...Array(N).keys()].filter((i) => inOpus(i) && Number.isFinite(pred(OPUS)[i]) && Number.isFinite(pred(FL)[i]));
    const po = pred(OPUS);
    const pf = pred(FL);
    const maePct = (s: number[], p: number[]) => (100 * mean(s.map((i) => Math.abs(p[i] - t[i])))) / mean(s.map((i) => t[i]));
    const rand = mulberry32(5006);
    const diffs: number[] = [];
    for (let b = 0; b < 10000; b++) {
      const s = idx.map(() => idx[Math.floor(rand() * idx.length)]);
      diffs.push(maePct(s, po) - maePct(s, pf));
    }
    const us = runs.get(OPUS)!;
    const cost = mean([...us.values()].map((l) => l.usage?.costUsd ?? 0));
    const secs = median([...us.values()].map((l) => (l.latencyMs ?? NaN) / 1000).filter(Number.isFinite));
    md.push(
      `Opus minus Flash Lite on these dishes: ${f1(maePct(idx, po) - maePct(idx, pf))} points of MAE % of mean ` +
        `(95% bootstrap interval ${f1(quantile(diffs, 0.025))} to ${f1(quantile(diffs, 0.975))}, ${idx.length} dishes). ` +
        `Opus cost $${cost.toFixed(4)} a photo and took a median ${f1(secs)} s.`,
      '',
    );
  }

  // ---------- too high or too low, by dish size ----------
  md.push('## Bias by dish size', '');
  md.push('Each cell: bias (mean estimate minus mean truth, as a percent of mean truth), then the share of dishes estimated too low.', '');
  const bandKeep = (b: (typeof SIZE_BANDS)[number]) => (i: number) => t[i] >= b.min && t[i] < b.max;
  const bandCell = (p: number[], keep: (i: number) => boolean) => {
    const idx = [...Array(N).keys()].filter((i) => keep(i) && Number.isFinite(p[i]));
    const bias = (100 * mean(idx.map((i) => p[i] - t[i]))) / mean(idx.map((i) => t[i]));
    const under = (100 * idx.filter((i) => p[i] < t[i]).length) / idx.length;
    return `${signed(bias)} (${pct0(under)} low)`;
  };
  const bandHead = ['Run', ...SIZE_BANDS.map((b) => `${b.label} (${t.filter((x) => x >= b.min && x < b.max).length})`)];
  const bandRuns = [
    ...FULL_RUNS,
    ['improve/told-fats-google_gemini-3.1-flash-lite', 'Flash Lite + added fat'],
    ['improve/told-weight-google_gemini-3.1-flash-lite', 'Flash Lite + food weight'],
  ] as const;
  md.push(table(bandHead, bandRuns.map(([run, label]) => [label, ...SIZE_BANDS.map((b) => bandCell(pred(run), bandKeep(b)))])), '');
  md.push('Mean weighed calories and mean estimate per band, Flash Lite photo only:', '');
  md.push(
    table(
      ['Band', 'Dishes', 'Mean truth (kcal)', 'Mean estimate (kcal)'],
      SIZE_BANDS.map((b) => {
        const p = pred(FL);
        const idx = [...Array(N).keys()].filter((i) => bandKeep(b)(i) && Number.isFinite(p[i]));
        return [b.label, idx.length, kcal0(mean(idx.map((i) => t[i]))), kcal0(mean(idx.map((i) => p[i])))];
      }),
    ),
    '',
  );

  // ---------- added fat ----------
  const addedFat = dishes.map((d) => d.ingredients.filter((x) => ADDED_FAT.test(normalize(x.name))).reduce((s, x) => s + x.grams, 0));
  const FAT_GROUPS = [
    { label: '10 g or more of oil, butter or dressing', keep: (i: number) => addedFat[i] >= 10 },
    { label: 'Some, under 10 g', keep: (i: number) => addedFat[i] > 0 && addedFat[i] < 10 },
    { label: 'None', keep: (i: number) => addedFat[i] === 0 },
  ];
  md.push('## Bias by added fat', '');
  md.push('Added fat is any ingredient named oil, butter, margarine, mayonnaise, dressing, vinaigrette, pesto, aioli or ghee. Cells as above.', '');
  md.push(
    table(
      ['Run', ...FAT_GROUPS.map((g) => `${g.label} (${[...Array(N).keys()].filter(g.keep).length})`)],
      bandRuns.map(([run, label]) => [label, ...FAT_GROUPS.map((g) => bandCell(pred(run), g.keep))]),
    ),
    '',
  );

  // ---------- macros ----------
  md.push('## Bias in weight and macros', '');
  md.push(
    table(
      ['Run', 'Weight', 'Fat', 'Carbs', 'Protein'],
      BASE.map(([run, label]) => [label, ...(['massG', 'fatG', 'carbsG', 'proteinG'] as const).map((f) => signed(fieldBias(run, f)))]),
    ),
    '',
  );

  // ---------- full meals ----------
  md.push('## Dishes of 400 kcal or more', '');
  md.push(
    table(
      ['Run', 'Dishes', 'Mean truth (kcal)', 'Mean estimate (kcal)', 'Average gap (kcal)', 'Bias', 'Too low'],
      FULL_RUNS.map(([run, label]) => {
        const p = pred(run);
        const idx = [...Array(N).keys()].filter((i) => t[i] >= 400 && Number.isFinite(p[i]));
        const gap = mean(idx.map((i) => p[i] - t[i]));
        return [
          label,
          idx.length,
          kcal0(mean(idx.map((i) => t[i]))),
          kcal0(mean(idx.map((i) => p[i]))),
          `${gap > 0 ? '+' : ''}${Math.round(gap)}`,
          signed((100 * gap) / mean(idx.map((i) => t[i]))),
          pct0((100 * idx.filter((i) => p[i] < t[i]).length) / idx.length),
        ];
      }),
    ),
    '',
  );

  // ---------- where the error comes from ----------
  {
    const pk = pred(FL);
    const pmass = pred(FL, 'massG');
    const idx = [...Array(N).keys()].filter((i) => Number.isFinite(pk[i]) && pmass[i] > 0);
    const dT = idx.map((i) => t[i] / tm[i]);
    const dP = idx.map((i) => pk[i] / pmass[i]);
    const massErr = (100 * mean(idx.map((i) => Math.abs(pmass[i] - tm[i])))) / mean(idx.map((i) => tm[i]));
    const densErr = (100 * mean(dP.map((d, j) => Math.abs(d - dT[j])))) / mean(dT);
    const tk = idx.map((i) => t[i]);
    const maeOf = (xs: number[]) => (100 * mean(xs.map((x, j) => Math.abs(x - tk[j])))) / mean(tk);
    const weightRight = maeOf(idx.map((i, j) => dP[j] * tm[i]));
    const densityRight = maeOf(idx.map((i, j) => dT[j] * pmass[i]));
    const errs = [...Array(N).keys()].filter((i) => Number.isFinite(pk[i])).map((i) => Math.abs(pk[i] - t[i])).sort((a, b) => b - a);
    const top = Math.ceil(0.1 * errs.length);
    const topShare = (100 * errs.slice(0, top).reduce((a, b) => a + b, 0)) / errs.reduce((a, b) => a + b, 0);
    md.push('## Where the error comes from (Flash Lite, photo only)', '');
    md.push(
      table(
        ['Measure', 'Value'],
        [
          ['Weight MAE, % of mean weight', pct(massErr)],
          ['Calories per gram MAE, % of mean', pct(densErr)],
          ['Calorie MAE % if the weight were right (true weight x model kcal per gram)', pct(weightRight)],
          ['Calorie MAE % if the kcal per gram were right (true kcal per gram x model weight)', pct(densityRight)],
          [`Share of all calorie error in the worst 10% of dishes (${top})`, pct0(topShare)],
          ['Dishes with 10 g or more added fat', addedFat.filter((g) => g >= 10).length],
        ],
        [false, true],
      ),
      '',
    );
  }

  // ---------- experiments ----------
  md.push('## Experiments (Gemini 3.1 Flash Lite, every test dish)', '');
  md.push('The "person says" runs use the dish\'s true values in place of an answer, so they show the most each question could gain.', '');
  md.push(
    table(
      [...STAT_HEAD, 'Weight bias', 'Cost per photo', 'Median time'],
      EXPERIMENTS.map(([run, label]) => {
        const lines = [...runs.get(run)!.values()];
        const cost = mean(lines.map((l) => l.usage?.costUsd ?? 0));
        const secs = median(lines.map((l) => (l.latencyMs ?? NaN) / 1000).filter(Number.isFinite));
        return [...statRow(label, stats(pred(run))), signed(fieldBias(run, 'massG')), `$${cost.toFixed(5)}`, `${f1(secs)} s`];
      }),
    ),
    '',
  );
  const total = EXPERIMENTS.slice(1).reduce((s, [run]) => s + [...runs.get(run)!.values()].reduce((a, l) => a + (l.usage?.costUsd ?? 0), 0), 0);
  md.push(`The four experiment runs cost $${total.toFixed(2)} in all.`, '');

  // ---------- combinations, computed from saved answers ----------
  const foods = await loadFoodTable(DATA);
  const kpg = new Map(foods.map((f) => [f.name, f.kcal]));
  const ti = runs.get('improve/told-ingredients-google_gemini-3.1-flash-lite')!;
  const trueGrams = (d: Line) => {
    const m = new Map<string, number>();
    for (const x of d.ingredients) m.set(normalize(x.name), (m.get(normalize(x.name)) ?? 0) + x.grams);
    return m;
  };
  /** The told-ingredients answer, leaving out items the dish holds less than minG of, optionally scaled to the true weight. */
  const ingredientEstimate = (minG: number, scaled: boolean) =>
    dishes.map((d, i) => {
      const line = ti.get(d.dishId);
      if (!line?.ok) return NaN;
      const tg = trueGrams(d);
      const items = (line.items ?? []).filter((it) => it.ingredient && (tg.get(it.ingredient) ?? 0) >= minG);
      const g = items.reduce((s, it) => s + it.grams, 0);
      const k = items.reduce((s, it) => s + (kpg.get(it.ingredient!) ?? NaN) * it.grams, 0);
      return scaled ? (g > 0 ? (k * tm[i]) / g : NaN) : k;
    });
  const scaleToWeight = (run: string) => {
    const k = pred(run);
    const m = pred(run, 'massG');
    return dishes.map((_, i) => (m[i] > 0 ? (k[i] * tm[i]) / m[i] : NaN));
  };
  const traceKcal = mean(
    dishes.map((d) => {
      const tg = trueGrams(d);
      return (ti.get(d.dishId)?.items ?? []).filter((it) => it.ingredient && (tg.get(it.ingredient) ?? 0) < 2).reduce((s, it) => s + it.kcal, 0);
    }),
  );

  const combos: [string, number[]][] = [
    ['Ingredient list, items under 2 g left out', ingredientEstimate(2, false)],
    ['Ingredient list, items under 5 g left out', ingredientEstimate(5, false)],
    ['Added fat + food weight', scaleToWeight('improve/told-fats-google_gemini-3.1-flash-lite')],
    ['Food table + food weight', scaleToWeight('improve/table-google_gemini-3.1-flash-lite')],
    ['Every ingredient + food weight', ingredientEstimate(0, true)],
    ['Ingredients of 5 g or more + food weight', ingredientEstimate(5, true)],
  ];
  const trainFile = path.join(DATA, 'train.json');
  if (existsSync(trainFile)) {
    const train: Dish[] = JSON.parse(await readFile(trainFile, 'utf8'));
    const byName = new Map<string, number[]>();
    for (const d of train) for (const x of d.ingredients) byName.set(normalize(x.name), [...(byName.get(normalize(x.name)) ?? []), x.grams]);
    const typical = new Map([...byName].map(([k, v]) => [k, median(v)]));
    const overall = median(train.flatMap((d) => d.ingredients.map((x) => x.grams)));
    combos.push([
      'No photo: ingredient list + food weight, typical portions from the training dishes',
      dishes.map((d, i) => {
        const names = d.ingredients.map((x) => normalize(x.name));
        const g = names.map((n) => typical.get(n) ?? overall);
        const k = names.reduce((s, n, j) => s + g[j] * (kpg.get(n) ?? NaN), 0);
        return (k * tm[i]) / g.reduce((a, b) => a + b, 0);
      }),
    ]);
  }
  combos.push([
    'Every ingredient weighed, food table (how the labels were made)',
    dishes.map((d) => d.ingredients.reduce((s, x) => s + x.grams * (kpg.get(normalize(x.name)) ?? NaN), 0)),
  ]);
  md.push('## Combinations, computed from the saved answers', '');
  md.push(
    'No new model calls. "+ food weight" scales an answer\'s grams so they add up to the weighed total; on the plain photo answers this scaling ' +
      `gives ${pct(stats(scaleToWeight(FL)).maePct)}, close to the ${pct(stats(pred('improve/told-weight-google_gemini-3.1-flash-lite')).maePct)} of the real run that told the model the weight. ` +
      `In the ingredient-list run the model gave a mean ${f1(traceKcal)} kcal per dish to items the dish holds less than 2 g of.`,
    '',
  );
  md.push(table(STAT_HEAD, combos.map(([label, p]) => statRow(label, stats(p)))), '');
  if (!existsSync(trainFile)) md.push('The "no photo" row needs eval/data/train.json: run npm run eval:download.', '');

  await writeFile(OUT, md.join('\n'));
  console.log(`wrote ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
