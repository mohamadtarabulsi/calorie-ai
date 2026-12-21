/**
 * Would looking calories up in a food table beat the model's own numbers? Several open-source
 * calorie apps do it that way. This keeps the default model's foods and grams from the saved
 * accuracy run and swaps its calories per gram for the table's.
 *
 *   npm run eval:lookup
 *
 * The table is Nutrition5k's own, which the reference values were computed from, so this is the
 * best case for a lookup. Makes no model calls; downloads the table on first use (about 30 KB).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { loadFoodTable, lookup } from './foods';
import { mean, mulberry32, quantile, type Totals } from './metrics';

const DATA = path.resolve('eval/data');
const RESULTS = path.resolve('eval/results');
const RUN = 'google_gemini-3.1-flash-lite-medium';
const RESAMPLES = 4000;

type Line = {
  dishId: string;
  ok: boolean;
  truth: Totals;
  predicted: Totals | null;
  items?: { name: string; grams: number; kcal: number }[];
};

const f1 = (x: number) => x.toFixed(1);
const signed = (x: number) => `${x > 0 ? '+' : ''}${f1(x)}`;

async function main() {
  await mkdir(DATA, { recursive: true });
  const table = new Map((await loadFoodTable(DATA)).map((f) => [f.name, f]));
  const dishes = (await readFile(path.join(RESULTS, `${RUN}.jsonl`), 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Line)
    .filter((d) => d.ok && d.predicted && d.items);

  const truth = dishes.map((d) => d.truth.kcal);
  const own = dishes.map((d) => d.items!.reduce((s, i) => s + i.kcal, 0));
  const maePct = (est: readonly number[], idx: readonly number[]) =>
    (100 * mean(idx.map((i) => Math.abs(est[i] - truth[i])))) / mean(idx.map((i) => truth[i]));
  const all = dishes.map((_, i) => i);

  const rows = [`| The model's own calories per gram | | | ${f1(maePct(own, all))}% | |`];
  for (const [label, accept] of [
    ['Table, where the name matches exactly', ['exact']],
    ['Table, where the name matches exactly or closely', ['exact', 'close']],
  ] as const) {
    let foods = 0;
    let matched = 0;
    let kcal = 0;
    let matchedKcal = 0;
    const est = dishes.map((d) =>
      d.items!.reduce((sum, item) => {
        const { food, match } = lookup(table, item.name);
        const use = food !== null && (accept as readonly string[]).includes(match);
        foods += 1;
        kcal += item.kcal;
        if (use) {
          matched += 1;
          matchedKcal += item.kcal;
        }
        return sum + (use ? item.grams * food.kcal : item.kcal);
      }, 0),
    );
    const rand = mulberry32(5006);
    const gains = Array.from({ length: RESAMPLES }, () => {
      const idx = all.map(() => Math.floor(rand() * all.length));
      return maePct(est, idx) - maePct(own, idx);
    });
    const ci = `${signed(maePct(est, all) - maePct(own, all))} points (${signed(quantile(gains, 0.025))} to ${signed(quantile(gains, 0.975))})`;
    rows.push(`| ${label} | ${matched} of ${foods} | ${Math.round((100 * matchedKcal) / kcal)}% | ${f1(maePct(est, all))}% | ${ci} |`);
  }

  const text = [
    '# Calories from a food table instead of the model',
    '',
    `Gemini 3.1 Flash Lite's foods and grams on ${dishes.length} test dishes, with calories per gram from Nutrition5k's food table where the food's name matches. 95% intervals from ${RESAMPLES.toLocaleString('en-US')} paired bootstrap resamples. Written by \`npm run eval:lookup\`.`,
    '',
    '| Calories per gram from | Foods matched | Share of calories | Error (% of mean) | Change (95% CI) |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...rows,
    '',
  ].join('\n');
  await writeFile(path.join(RESULTS, 'lookup.md'), text);
  console.log(text);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
