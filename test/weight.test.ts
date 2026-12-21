import { describe, expect, it } from 'vitest';

import { mulberry32 } from '../eval/metrics';
import { addDays } from '../src/core/dates';
import type { WeighIn } from '../src/core/types';
import { KCAL_PER_KG, measuredBurn, weightTrend, withWeighIn, type LoggedDay } from '../src/core/weight';

const START = '2026-11-01';
const day = (i: number) => addDays(START, i);

/** A person who burns `burn` a day, eats `eats`, and logs `logs` times what they eat. */
function person(o: { burn: number; eats: number; logs?: number; days?: number; noiseKg?: number; exercise?: number; seed?: number }) {
  const rand = mulberry32(o.seed ?? 1);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const count = o.days ?? 28;
  const exercise = o.exercise ?? 0;
  const weights: WeighIn[] = [];
  const days: LoggedDay[] = [];
  for (let i = 0; i < count; i += 1) {
    weights.push({ date: day(i), kg: 80 + ((o.eats - o.burn - exercise) * i) / KCAL_PER_KG + (o.noiseKg ?? 0) * normal() });
    days.push({ date: day(i), kcal: o.eats * (o.logs ?? 1), exercise });
  }
  return { weights, days, today: day(count) };
}

const ready = (b: ReturnType<typeof measuredBurn>) => {
  if (!b.ready) throw new Error(b.need);
  return b;
};

describe('weigh-ins', () => {
  it('keeps one a day, in order', () => {
    const w = withWeighIn(withWeighIn([{ date: day(3), kg: 80 }], { date: day(1), kg: 81 }), { date: day(3), kg: 79 });
    expect(w).toEqual([
      { date: day(1), kg: 81 },
      { date: day(3), kg: 79 },
    ]);
  });

  it('finds the slope of a straight line', () => {
    const t = weightTrend([0, 5, 9, 20].map((i) => ({ date: day(i), kg: 90 - 0.1 * i })));
    expect(t.slope).toBeCloseTo(-0.1);
    expect(t.at(day(10))).toBeCloseTo(89);
  });
});

describe('measuredBurn', () => {
  it('moves most of the way from the formula to the truth in four weeks', () => {
    const b = ready(measuredBurn({ ...person({ burn: 2700, eats: 2300 }), formulaKcal: 2300 }));
    expect(b.kcal).toBeGreaterThan(2600);
    expect(b.kcal).toBeLessThanOrEqual(2700);
    expect(b.changeKg).toBeCloseTo((-400 * 27) / KCAL_PER_KG, 1);
  });

  it('trusts two weeks less than four', () => {
    const short = ready(measuredBurn({ ...person({ burn: 2700, eats: 2300, days: 15 }), formulaKcal: 2300 }));
    const long = ready(measuredBurn({ ...person({ burn: 2700, eats: 2300, days: 28 }), formulaKcal: 2300 }));
    expect(short.kcal).toBeLessThan(long.kcal);
    expect(short.plusMinus).toBeGreaterThan(long.plusMinus);
  });

  it('is measured in logged calories, so steady under-logging cancels out', () => {
    // Eats 2,300 and burns 2,300, but every estimate is 10% low.
    const b = ready(measuredBurn({ ...person({ burn: 2300, eats: 2300, logs: 0.9 }), formulaKcal: 2300 }));
    expect(b.kcal).toBeLessThan(2130); // eating this many logged calories keeps their weight steady
    expect(b.kcal).toBeGreaterThanOrEqual(2070);
  });

  it('leaves logged exercise out, since the app adds it back each day', () => {
    const p = person({ burn: 2300, eats: 2600, exercise: 300 });
    expect(ready(measuredBurn({ ...p, formulaKcal: 2300 })).kcal).toBe(2300);
  });

  it('is off by about as much as it says when weight jumps around', () => {
    let inside = 0;
    const runs = 400;
    const rand = mulberry32(99);
    for (let seed = 1; seed <= runs; seed += 1) {
      // The formula is wrong too, by up to 500 kcal either way.
      const formulaKcal = 2000 + 1000 * rand();
      const b = ready(measuredBurn({ ...person({ burn: 2500, eats: 2200, noiseKg: 0.5, seed }), formulaKcal }));
      if (Math.abs(b.kcal - 2500) <= 2 * b.plusMinus) inside += 1;
    }
    expect(inside / runs).toBeGreaterThan(0.93);
  });

  it('asks for what is missing', () => {
    const need = (o: Partial<Parameters<typeof measuredBurn>[0]>) => {
      const b = measuredBurn({ weights: [], days: [], today: day(40), formulaKcal: 2300, ...o });
      return b.ready ? '' : b.need;
    };
    const p = person({ burn: 2300, eats: 2300 });
    expect(need({})).toMatch(/Weigh yourself/);
    expect(need({ weights: p.weights.slice(0, 4) })).toMatch(/1 more weigh-in to go/);
    expect(need({ weights: p.weights.slice(0, 10) })).toMatch(/again in 5 days/);
    expect(need({ weights: p.weights, days: p.days.slice(0, 9) })).toMatch(/9 of the 27 days/);
  });

  it('ignores today and days someone stopped logging halfway', () => {
    const p = person({ burn: 2300, eats: 2300 });
    const days = p.days.map((d, i) => (i === 5 ? { ...d, kcal: 300 } : d));
    expect(ready(measuredBurn({ ...p, days, formulaKcal: 2300 })).kcal).toBe(2300);
    expect(ready(measuredBurn({ ...p, days: p.days.map((d, i) => (i === 26 ? { ...d, kcal: 9000 } : d)), today: day(26), formulaKcal: 2300 })).kcal).toBe(2300);
  });
});
