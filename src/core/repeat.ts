import type { Meal, MealSlot } from './types';

const DAY_MS = 86_400_000;
/** A meal's pull halves every two weeks since it was eaten. */
const HALF_LIFE_DAYS = 14;

const keyOf = (m: Meal) => m.title.trim().toLowerCase();

/**
 * Meals worth offering again: the ones eaten often and lately, with a nudge for the ones usually
 * eaten at this time of day. The newest version of each is kept, with any portion fixes.
 */
export function mealsToRepeat(meals: readonly Meal[], now: Date, slot: MealSlot, limit = 5): Meal[] {
  const groups = new Map<string, { newest: Meal; score: number }>();
  for (const m of meals) {
    if (m.source === 'sample' || m.items.length === 0) continue;
    const age = Math.max(0, (now.getTime() - Date.parse(m.loggedAt)) / DAY_MS);
    const score = 0.5 ** (age / HALF_LIFE_DAYS) * (m.slot === slot ? 2 : 1);
    const group = groups.get(keyOf(m));
    if (!group) groups.set(keyOf(m), { newest: m, score });
    else {
      group.score += score;
      if (m.loggedAt > group.newest.loggedAt) group.newest = m;
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((g) => g.newest);
}
