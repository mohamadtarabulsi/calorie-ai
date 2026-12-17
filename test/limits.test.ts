import { describe, expect, it } from 'vitest';

import { DailyBudget, WindowLimiter } from '../src/server/limits';

describe('WindowLimiter', () => {
  it('allows up to the limit and then reports when to retry', () => {
    let t = 0;
    const lim = new WindowLimiter(2, 60_000, () => t);
    expect(lim.take('a').ok).toBe(true);
    t = 10_000;
    expect(lim.take('a').ok).toBe(true);
    t = 20_000;
    expect(lim.take('a')).toEqual({ ok: false, retryAfterSec: 40 });
    expect(lim.take('b').ok).toBe(true);
    t = 60_001;
    expect(lim.take('a').ok).toBe(true);
  });
});

describe('DailyBudget', () => {
  it('resets at the start of each UTC day', () => {
    let t = Date.UTC(2026, 11, 17, 23, 0);
    const budget = new DailyBudget(2, () => t);
    expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(false);
    t = Date.UTC(2026, 11, 18, 0, 1);
    expect(budget.take()).toBe(true);
  });
});
