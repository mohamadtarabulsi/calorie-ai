/**
 * Fits the likely range the app shows beside an estimate, and checks it on dishes left out of
 * the fit. Reads the saved per-dish results, makes no model calls and costs nothing.
 *
 *   npm run eval:range
 *
 * The range runs from the 10th to the 90th percentile of true calories over estimated calories,
 * in three bands of estimate size. Dishes photographed close together can be the same plate at
 * two stages, so the check leaves out whole photo sessions rather than single dishes.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { rangeFactors, type Knot, type RangeKind } from '../src/core/range';
import { MIN_KCAL_FOR_PERCENT, mulberry32 } from './metrics';
import { BANDS, fitKnots, LEVEL, loadPairs, PAIRS, type Pair } from './range-fit';

const QWEN = 'qwen_qwen3.8-flash-default';
/** A gap this long between two photos starts a new session. */
const SESSION_GAP_S = 30 * 60;
const FOLDS = 10;
const REPEATS = 50;

const covers = (knots: readonly Knot[], p: Pair) => {
  const f = rangeFactors(p.est, knots);
  return p.truth >= p.est * f.low && p.truth <= p.est * f.high;
};

function sessions(pairs: readonly Pair[]): number[] {
  let session = 0;
  let last = -Infinity;
  return pairs.map((p) => {
    const t = Number(p.id.replace('dish_', ''));
    if (t - last > SESSION_GAP_S) session += 1;
    last = t;
    return session;
  });
}

/** Share of dishes inside a range fitted without their photo session, averaged over random folds. */
function heldOutCoverage(pairs: readonly Pair[]) {
  const rand = mulberry32(5006);
  const session = sessions(pairs);
  const count = Math.max(...session);
  const hits = pairs.map(() => 0);
  for (let r = 0; r < REPEATS; r += 1) {
    const fold = Array.from({ length: count + 1 }, () => Math.floor(rand() * FOLDS));
    for (let f = 0; f < FOLDS; f += 1) {
      const knots = fitKnots(pairs.filter((_, i) => fold[session[i]] !== f));
      pairs.forEach((p, i) => {
        if (fold[session[i]] === f && covers(knots, p)) hits[i] += 1;
      });
    }
  }
  const share = (keep: (p: Pair) => boolean) => {
    const idx = pairs.map((p, i) => (keep(p) ? i : -1)).filter((i) => i >= 0);
    return { n: idx.length, inside: idx.reduce((s, i) => s + hits[i], 0) / (idx.length * REPEATS) };
  };
  return {
    sessions: count,
    all: share(() => true),
    small: share((p) => p.est < BANDS[0]),
    middle: share((p) => p.est >= BANDS[0] && p.est < BANDS[1]),
    large: share((p) => p.est >= BANDS[1]),
  };
}

/** Spearman rank correlation. Ties are too rare here to need averaging. */
function rankCorrelation(a: readonly number[], b: readonly number[]): number {
  const ranks = (xs: readonly number[]) => {
    const order = xs.map((_, i) => i).sort((i, j) => xs[i] - xs[j]);
    const r = xs.map(() => 0);
    order.forEach((i, rank) => (r[i] = rank));
    return r;
  };
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  return 1 - (6 * ra.reduce((s, r, i) => s + (r - rb[i]) ** 2, 0)) / (n * (n * n - 1));
}

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

async function main() {
  const lines = [
    '# Likely range',
    '',
    `True calories over estimated calories, 10th to 90th percentile (${Math.round(100 * LEVEL)}% of dishes), with a knot at the median estimate of each size band. Held-out coverage: ${FOLDS} folds of whole photo sessions, ${REPEATS} random splits. Written by \`npm run eval:range\`.`,
    '',
  ];
  for (const kind of Object.keys(PAIRS) as (keyof typeof PAIRS)[]) {
    const pairs = await PAIRS[kind]();
    const knots = fitKnots(pairs);
    const miss = pairs.reduce((sum, p) => sum + Math.abs(p.est - p.truth), 0) / pairs.reduce((sum, p) => sum + p.truth, 0);
    const sized = pairs.filter((p) => p.truth >= MIN_KCAL_FOR_PERCENT);
    const close = sized.filter((p) => Math.abs(p.est - p.truth) <= 0.2 * p.truth).length / sized.length;
    const cv = heldOutCoverage(pairs);
    lines.push(
      `## ${kind === 'overhead' ? 'Photo only' : 'Photo and food weight'} (${pairs.length} dishes, ${cv.sessions} sessions)`,
      '',
      '| Estimates | Knot | Low | High | Dishes | Held-out coverage |',
      '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...[cv.small, cv.middle, cv.large].map((s, i) => {
        const label = [`Under ${BANDS[0]} kcal`, `${BANDS[0]} to ${BANDS[1]}`, `${BANDS[1]} and over`][i];
        return `| ${label} | ${knots[i].kcal} kcal | ×${knots[i].low} | ×${knots[i].high} | ${s.n} | ${pct(s.inside)} |`;
      }),
      `| All | | | | ${cv.all.n} | ${pct(cv.all.inside)} |`,
      '',
      `Average miss of these estimates: ${pct(miss)} of the mean, with ${pct(close)} of dishes of ${MIN_KCAL_FOR_PERCENT} kcal and over within 20%.`,
      '',
    );
  }
  // The app blends in Qwen at effort low, whose per-dish answers are not saved here. Its run at
  // the default effort stands in for it.
  const photo = fitKnots(await PAIRS.overhead());
  const qwen = new Map((await loadPairs(QWEN)).map((p) => [p.id, p.est]));
  const blend = (await PAIRS.overhead())
    .filter((p) => qwen.has(p.id))
    .map((p) => ({ ...p, est: Math.sqrt(p.est * qwen.get(p.id)!), gap: Math.abs(Math.log(p.est / qwen.get(p.id)!)) }));
  const inside = blend.filter((p) => covers(photo, p)).length / blend.length;
  const known = blend.filter((p) => p.truth > 0);
  const gapVsMiss = rankCorrelation(
    known.map((p) => p.gap),
    known.map((p) => Math.abs(Math.log(p.truth / p.est))),
  );
  lines.push(
    `The photo-only range around the blend of Flash Lite and Qwen3.8 Flash (default effort) holds ${pct(inside)} of the ${blend.length} dishes both answered. How far apart the two models are says little about how wrong their blend is: rank correlation ${gapVsMiss.toFixed(2)}.`,
    '',
  );
  const out = path.resolve('eval/results/range.md');
  await writeFile(out, lines.join('\n'));
  console.log(lines.join('\n'));
  console.log(`Wrote ${path.relative(process.cwd(), out)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
