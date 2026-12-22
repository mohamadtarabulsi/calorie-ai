/**
 * Turns the saved answers of both models into one table for eval/correction.py, using the
 * app's own feature code. Writes eval/data/correction.json (not in the repo).
 *
 *   npx tsx eval/correction-data.ts
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { correctionFeatures, FEATURE_NAMES, foodGroup, type Answer } from '../src/core/correct';

type Totals = { kcal: number | null; massG: number; fatG: number | null; carbsG: number | null; proteinG: number | null };
type Saved = { dishId?: string; foods?: { name: string; grams: number }[]; photo?: string; meal?: string; ok: boolean; truth: Totals; predicted: (Totals & { kcal: number }) | null; items: { name: string; grams: number; kcal: number }[] };

const RESULTS = path.resolve('eval/results');
const SETS: Record<string, [first: string, second: string]> = {
  n5k_train: ['photo/train/app-google_gemini-3.1-flash-lite-s1.jsonl', 'photo/train/app-qwen_qwen3.8-flash-low-s1.jsonl'],
  n5k_test: ['google_gemini-3.1-flash-lite-medium.jsonl', 'photo/test/app-qwen_qwen3.8-flash-low-s2.jsonl'],
  nvr: ['phone/nvr/google_gemini-3.1-flash-lite-medium.jsonl', 'phone/nvr/qwen_qwen3.8-flash-low.jsonl'],
  ecu: ['phone/ecu/google_gemini-3.1-flash-lite-medium.jsonl', 'phone/ecu/qwen_qwen3.8-flash-low.jsonl'],
  fpb: ['phone/fpb/google_gemini-3.1-flash-lite-medium.jsonl', 'phone/fpb/qwen_qwen3.8-flash-low.jsonl'],
  ace: ['phone/ace/google_gemini-3.1-flash-lite-medium.jsonl', 'phone/ace/qwen_qwen3.8-flash-low.jsonl'],
};

async function load(file: string): Promise<Map<string, Saved>> {
  const full = path.join(RESULTS, file);
  if (!existsSync(full)) return new Map();
  const rows = (await readFile(full, 'utf8')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as Saved);
  return new Map(rows.map((r) => [r.dishId ?? r.photo!, r]));
}

const answer = (r: Saved): Answer => ({ foods: r.items, protein: r.predicted!.proteinG ?? 0, carbs: r.predicted!.carbsG ?? 0, fat: r.predicted!.fatG ?? 0 });

async function main() {
  const rows: object[] = [];
  for (const [set, [firstFile, secondFile]] of Object.entries(SETS)) {
    const [first, second] = [await load(firstFile), await load(secondFile)];
    let both = 0;
    const failed = [...second.values()].filter((r) => !r.ok).length;
    for (const [id, a] of first) {
      const b = second.get(id);
      const usable = a.ok && a.predicted && a.predicted.kcal > 0;
      const checked = usable && b?.ok && b.predicted && b.predicted.kcal > 0;
      if (checked) both += 1;
      rows.push({
        set,
        id,
        meal: a.meal ?? id,
        // Every size of the same weighed food stays on one side of a split.
        group: set === 'fpb' || set === 'ecu' ? (a.foods ?? []).map((f) => f.name).sort().join('+') : (a.meal ?? id),
        foodsTrue: (a.foods ?? []).map((f) => f.name),
        truth: a.truth,
        first: usable ? { kcal: a.predicted!.kcal, massG: a.predicted!.massG } : null,
        second: checked ? { kcal: b!.predicted!.kcal, massG: b!.predicted!.massG } : null,
        foods: a.items.map((i) => [i.name, foodGroup(i.name), i.grams, i.kcal]),
        // When the second model failed, the app keeps the first answer. Not asked yet: no row.
        x: checked ? correctionFeatures(answer(a), answer(b!)) : usable && b ? correctionFeatures(answer(a), answer(a)) : null,
        xFirst: usable ? correctionFeatures(answer(a), answer(a)) : null,
      });
    }
    console.log(`${set}: ${first.size} first answers, ${second.size} second (${failed} failed), ${both} usable pairs`);
  }
  await writeFile('eval/data/correction.json', JSON.stringify({ features: FEATURE_NAMES, rows }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
