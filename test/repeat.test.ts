import { describe, expect, it } from 'vitest';

import { mealsToRepeat } from '../src/core/repeat';
import type { Meal } from '../src/core/types';

const NOW = new Date('2026-12-21T18:00:00Z');
let n = 0;
const meal = (title: string, daysAgo: number, more: Partial<Meal> = {}): Meal => ({
  id: `m${n++}`,
  date: '2026-12-01',
  loggedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
  slot: 'lunch',
  title,
  items: [{ id: 'i', name: title, grams: 100, per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, confidence: 'high' }],
  source: 'photo',
  ...more,
});

describe('mealsToRepeat', () => {
  it('puts frequent and recent meals first and lists each once', () => {
    const list = mealsToRepeat([meal('Oats', 1), meal('oats ', 2), meal('Oats', 3), meal('Ramen', 1), meal('Curry', 60)], NOW, 'lunch');
    expect(list.map((m) => m.title)).toEqual(['Oats', 'Ramen', 'Curry']);
  });

  it('offers the newest version, with its portions', () => {
    const newest = meal('Oats', 1);
    expect(mealsToRepeat([meal('Oats', 5), newest, meal('Oats', 3)], NOW, 'lunch')[0]).toBe(newest);
  });

  it('leans towards what is usually eaten at this time of day', () => {
    const meals = [meal('Oats', 1, { slot: 'breakfast' }), meal('Steak', 3, { slot: 'dinner' })];
    expect(mealsToRepeat(meals, NOW, 'breakfast')[0].title).toBe('Oats');
    expect(mealsToRepeat(meals, NOW, 'dinner')[0].title).toBe('Steak');
  });

  it('leaves out samples and keeps to the limit', () => {
    const meals = [meal('Sample', 0, { source: 'sample' }), ...Array.from({ length: 9 }, (_, i) => meal(`Meal ${i}`, i))];
    const list = mealsToRepeat(meals, NOW, 'lunch', 5);
    expect(list).toHaveLength(5);
    expect(list.some((m) => m.title === 'Sample')).toBe(false);
  });
});
