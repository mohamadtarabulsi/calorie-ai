/**
 * Turns the results files in eval/results/ into eval/RESULTS.md and eval/results/summary.json.
 *
 *   npm run eval:report
 */
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  biasBySize,
  bootstrap,
  calorieStats,
  correlation,
  fieldStats,
  FIELDS,
  mean,
  meanBaselineRows,
  MIN_KCAL_FOR_PERCENT,
  quantile,
  type Row,
  type Totals,
} from './metrics';
import type { Dish } from './nutrition5k';
import { BATCH_DISCOUNT, requestCost } from './pricing';
import type { DishResult } from './run';

const DATA = path.resolve('eval/data');
const RESULTS = path.resolve('eval/results');

/** Table 3 of Thames et al. (CVPR 2021): models trained on Nutrition5k's own training dishes. */
const PAPER = [
  { label: 'Paper: guess the mean', kcal: ['150.8', '60.2'], mass: ['124.6', '58.5'], fat: ['8.2', '67.6'], carbs: ['12.5', '62.1'], protein: ['10.5', '62.1'] },
  { label: 'Paper: 2D direct prediction (trained on Nutrition5k)', kcal: ['70.6', '26.1'], mass: ['40.4', '18.8'], fat: ['5.0', '34.2'], carbs: ['6.1', '31.9'], protein: ['5.5', '29.5'] },
  { label: 'Paper: RGB + depth (trained on Nutrition5k)', kcal: ['47.6', '18.8'], mass: ['40.7', '18.9'], fat: ['2.27', '18.1'], carbs: ['4.6', '23.8'], protein: ['3.7', '20.9'] },
] as const;

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const f0 = (x: number) => (Number.isFinite(x) ? Math.round(x).toLocaleString('en-US') : 'n/a');
const signed = (x: number) => (Number.isFinite(x) ? `${x > 0 ? '+' : ''}${x.toFixed(1)}%` : 'n/a');
const dollars = (x: number) => (x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(3)}`);

async function readLines(file: string): Promise<DishResult[]> {
  const text = await readFile(file, 'utf8');
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as DishResult);
}

function summarize(name: string, results: DishResult[], trainMeans: Totals) {
  // Keep the latest line per dish (a rerun after a failure appends a new one).
  const latest = new Map<string, DishResult>();
  for (const r of results) latest.set(r.dishId, r);
  const all = [...latest.values()];
  const answered = all.filter((r) => r.ok);
  const rows: Row[] = answered.map((r) => ({ dishId: r.dishId, truth: r.truth, predicted: r.predicted! }));
  const first = all[0];

  const kcal = calorieStats(rows);
  const ci = bootstrap(rows, (s) => calorieStats(s).maePct);
  const baseline = calorieStats(meanBaselineRows(rows, trainMeans));
  const fields = Object.fromEntries(FIELDS.map((f) => [f, fieldStats(rows, f)])) as Record<(typeof FIELDS)[number], ReturnType<typeof fieldStats>>;

  // OpenRouter reports what each request cost; for the Claude API the price table gives it.
  const costs = answered
    .map((r) => (r.usage ? (r.usage.costUsd ?? requestCost(r.servedBy ?? r.model, r.usage)) : null))
    .filter((c): c is number => c !== null);
  const latencies = answered.map((r) => r.latencyMs).filter((x): x is number => x !== null);
  const errors = all.filter((r) => !r.ok).map((r) => r.error ?? 'unknown');
  const errorKinds: Record<string, number> = {};
  for (const e of errors) {
    const kind = e.split(':')[0];
    errorKinds[kind] = (errorKinds[kind] ?? 0) + 1;
  }

  const worst = answered
    .map((r) => ({ r, err: r.predicted!.kcal - r.truth.kcal }))
    .sort((a, b) => Math.abs(b.err) - Math.abs(a.err))
    .slice(0, 5)
    .map(({ r, err }) => ({
      dishId: r.dishId,
      trueKcal: Math.round(r.truth.kcal),
      estimatedKcal: Math.round(r.predicted!.kcal),
      errorKcal: Math.round(err),
      trueGrams: Math.round(r.truth.massG),
      estimatedGrams: Math.round(r.predicted!.massG),
      weighed: r.ingredients.slice(0, 6).map((i) => `${i.name} ${Math.round(i.grams)} g`).join(', '),
      estimated: r.items.slice(0, 6).map((i) => `${i.name} ${Math.round(i.grams)} g`).join(', '),
    }));

  return {
    name,
    model: first?.model,
    servedBy: [...new Set(answered.map((r) => r.servedBy).filter(Boolean))],
    effort: first?.effort,
    mode: first?.mode,
    dishes: all.length,
    answered: answered.length,
    notFood: answered.filter((r) => !r.isFood).length,
    errors: errorKinds,
    calories: { ...kcal, ci95: ci, correlation: correlation(rows) },
    fields,
    baseline: { mae: baseline.mae, maePct: baseline.maePct },
    bySize: biasBySize(rows),
    cost: {
      perPhotoLive: mean(costs),
      perPhotoBatch: mean(costs) * BATCH_DISCOUNT,
      per1000PhotosLive: mean(costs) * 1000,
    },
    tokens: {
      inputMean: mean(answered.map((r) => r.usage?.inputTokens ?? 0)),
      outputMean: mean(answered.map((r) => r.usage?.outputTokens ?? 0)),
    },
    latency: latencies.length
      ? { p50Ms: quantile(latencies, 0.5), p90Ms: quantile(latencies, 0.9), n: latencies.length }
      : null,
    worst,
  };
}

type Summary = ReturnType<typeof summarize>;

function markdown(runs: Summary[], testDishes: number, trainMeans: Totals): string {
  const lines: string[] = [];
  lines.push('# Accuracy on Nutrition5k');
  lines.push('');
  lines.push(
    `The app's photo analysis, run on the overhead photos of the Nutrition5k test split (${testDishes} dishes, each weighed ingredient by ingredient). ` +
      'Each photo goes through the same resize, prompt and checks as the app. Nothing is trained or tuned on these dishes: this is zero-shot. ' +
      'MAE is the mean absolute error; "% of mean" divides it by the mean true value, as Table 3 of the Nutrition5k paper does, so the rows can be compared.',
  );
  lines.push('');
  lines.push('## Calories and mass');
  lines.push('');
  lines.push('| Run | Dishes | Calorie MAE | % of mean (95% CI) | Median error per dish | Within 20% | Bias | Mass MAE | Cost per photo | Median time |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const r of runs) {
    const c = r.calories;
    const m = r.fields.massG;
    lines.push(
      `| ${r.model}, effort ${r.effort} | ${r.answered} | ${f1(c.mae)} kcal | ${f1(c.maePct)}% (${f1(c.ci95[0])} to ${f1(c.ci95[1])}) | ${f1(c.medianAbsPctError)}% | ${f0(c.within20Pct)}% | ${signed(c.biasPct)} | ${f1(m.mae)} g (${f1(m.maePct)}%) | ${dollars(r.cost.perPhotoLive)} | ${r.latency ? `${f1(r.latency.p50Ms / 1000)} s` : 'batch'} |`,
    );
  }
  for (const p of PAPER) {
    lines.push(`| ${p.label} | test split | ${p.kcal[0]} kcal | ${p.kcal[1]}% | | | | ${p.mass[0]} g (${p.mass[1]}%) | | |`);
  }
  lines.push('');
  lines.push('## Macronutrients (MAE in grams, % of mean)');
  lines.push('');
  lines.push('| Run | Fat | Carbs | Protein |');
  lines.push('| --- | ---: | ---: | ---: |');
  for (const r of runs) {
    const cell = (k: 'fatG' | 'carbsG' | 'proteinG') => `${f1(r.fields[k].mae)} g (${f1(r.fields[k].maePct)}%)`;
    lines.push(`| ${r.model}, effort ${r.effort} | ${cell('fatG')} | ${cell('carbsG')} | ${cell('proteinG')} |`);
  }
  for (const p of PAPER) {
    lines.push(`| ${p.label} | ${p.fat[0]} g (${p.fat[1]}%) | ${p.carbs[0]} g (${p.carbs[1]}%) | ${p.protein[0]} g (${p.protein[1]}%) |`);
  }
  lines.push('');
  lines.push('## By dish size');
  lines.push('');
  lines.push('Signed error shows whether estimates drift toward a "typical" plate: too high for small dishes, too low for big ones.');
  lines.push('');
  lines.push('| Run | Dish size | Dishes | Mean true | Mean estimate | MAE % | Bias |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const r of runs) {
    for (const b of r.bySize) {
      lines.push(`| ${r.model} | ${b.label} | ${b.n} | ${f0(b.meanTruth)} | ${f0(b.meanPredicted)} | ${f1(b.maePct)}% | ${signed(b.biasPct)} |`);
    }
  }
  lines.push('');
  lines.push('## Biggest misses');
  for (const r of runs) {
    lines.push('');
    lines.push(`### ${r.model}, effort ${r.effort}`);
    lines.push('');
    lines.push('| Dish | True | Estimate | Weighed | Estimated |');
    lines.push('| --- | ---: | ---: | --- | --- |');
    for (const w of r.worst) {
      lines.push(`| ${w.dishId} | ${w.trueKcal} kcal, ${w.trueGrams} g | ${w.estimatedKcal} kcal, ${w.estimatedGrams} g | ${w.weighed} | ${w.estimated} |`);
    }
  }
  lines.push('');
  lines.push('## Notes');
  lines.push('');
  lines.push(
    '- Nutrition5k is public, so a model may have seen some of its photos during its own training.',
    `- Guessing the training set's mean (${f0(trainMeans.kcal)} kcal, ${f0(trainMeans.massG)} g) on the same dishes gives a calorie MAE of ${runs[0] ? `${f1(runs[0].baseline.mae)} kcal (${f1(runs[0].baseline.maePct)}%)` : 'n/a'}.`,
  );
  lines.push(`- "Median error per dish" and "Within 20%" leave out dishes under ${MIN_KCAL_FOR_PERCENT} kcal, where a percent error means little.`);
  lines.push(
    '- Cost per photo is at live prices. Claude API runs are priced from the published price list (the Message Batches API bills half of that); OpenRouter runs use the cost OpenRouter reported for each request.',
  );
  lines.push(
    "- The paper's models were trained on Nutrition5k's training dishes; its 2D model was trained and tested on frames from side-angle videos, its depth models on the overhead RealSense photos used here. The comparison is a reference point, not a head-to-head.",
  );
  for (const r of runs) {
    const errs = Object.entries(r.errors).map(([k, v]) => `${v} ${k}`).join(', ');
    if (errs || r.notFood) {
      lines.push(`- ${r.model}: ${errs || 'no API errors'}${r.notFood ? `; ${r.notFood} photo${r.notFood === 1 ? '' : 's'} judged "not food" and counted as 0 kcal` : ''}.`);
    }
  }
  lines.push('');
  lines.push(
    'Source: Thames, Q. et al. "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food." CVPR 2021. https://doi.org/10.1109/CVPR46437.2021.00879. Dataset under CC BY 4.0.',
  );
  lines.push('');
  return lines.join('\n');
}

async function main() {
  if (!existsSync(RESULTS)) throw new Error('No eval/results folder yet. Run npm run eval:run first.');
  const files = (await readdir(RESULTS)).filter((f) => f.endsWith('.jsonl')).sort();
  if (!files.length) throw new Error('No results files in eval/results.');

  const train: Dish[] = JSON.parse(await readFile(path.join(DATA, 'train.json'), 'utf8'));
  const test: Dish[] = JSON.parse(await readFile(path.join(DATA, 'test.json'), 'utf8'));
  const trainMeans: Totals = {
    kcal: mean(train.map((d) => d.kcal)),
    massG: mean(train.map((d) => d.massG)),
    fatG: mean(train.map((d) => d.fatG)),
    carbsG: mean(train.map((d) => d.carbsG)),
    proteinG: mean(train.map((d) => d.proteinG)),
  };

  const runs: Summary[] = [];
  for (const file of files) {
    runs.push(summarize(file.replace(/\.jsonl$/, ''), await readLines(path.join(RESULTS, file)), trainMeans));
  }
  runs.sort((a, b) => a.calories.maePct - b.calories.maePct);

  await writeFile(path.join(RESULTS, 'summary.json'), JSON.stringify({ testDishes: test.length, trainMeans, runs }, null, 2));
  await writeFile(path.resolve('eval/RESULTS.md'), markdown(runs, test.length, trainMeans));
  for (const r of runs) {
    console.log(
      `${r.name}: ${r.answered}/${r.dishes} answered, calorie MAE ${f1(r.calories.mae)} kcal (${f1(r.calories.maePct)}%), ` +
        `within 20%: ${f0(r.calories.within20Pct)}%, bias ${signed(r.calories.biasPct)}, ${dollars(r.cost.perPhotoLive)} per photo`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
