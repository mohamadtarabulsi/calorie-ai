import { describe, expect, it } from 'vitest';

import { mergeBackup, readBackup, trimThumbnails, writeBackup, type Log } from '../src/core/backup';
import { DEFAULT_PROFILE } from '../src/core/targets';
import type { Meal } from '../src/core/types';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQ';
const meal = (id: string, more: Partial<Meal> = {}): Meal => ({
  id,
  date: '2026-12-20',
  loggedAt: '2026-12-20T18:00:00.000Z',
  slot: 'dinner',
  title: `Meal ${id}`,
  items: [{ id: `${id}-1`, name: 'rice', grams: 200, per100g: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }, confidence: 'medium' }],
  source: 'photo',
  thumbnail: PHOTO,
  ...more,
});
const log = (more: Partial<Log> = {}): Log => ({
  profile: DEFAULT_PROFILE,
  meals: [meal('a')],
  exercises: [{ id: 'e', date: '2026-12-20', loggedAt: '2026-12-20T12:00:00.000Z', activityId: 'run', minutes: 30, kcal: 300 }],
  weights: [{ date: '2026-12-20', kg: 80 }],
  skippedDays: ['2026-12-19'],
  ...more,
});
const file = (changes: object) => JSON.stringify({ ...JSON.parse(writeBackup(log())), ...changes });

describe('backup file', () => {
  it('comes back exactly as it was saved', () => {
    expect(readBackup(writeBackup(log()))).toEqual(log());
  });

  it('reads a backup from before weigh-ins existed', () => {
    expect(readBackup(file({ weights: undefined })).weights).toEqual([]);
  });

  it('turns down other files', () => {
    expect(() => readBackup('not json')).toThrow("isn't a Calorie AI backup");
    expect(() => readBackup('{"app":"other"}')).toThrow("isn't a Calorie AI backup");
    expect(() => readBackup('null')).toThrow("isn't a Calorie AI backup");
    expect(() => readBackup(file({ meals: [{ id: 'a' }] }))).toThrow('damaged');
  });

  it('drops a picture that points at a web address', () => {
    const [m] = readBackup(file({ meals: [meal('a', { thumbnail: 'https://example.com/track.jpg' })] })).meals;
    expect(m.thumbnail).toBeUndefined();
    expect(m.title).toBe('Meal a');
  });
});

describe('mergeBackup', () => {
  it('adds what is missing and keeps this device’s version of the rest', () => {
    const mine = log({ meals: [meal('a', { title: 'Edited here' })], weights: [{ date: '2026-12-20', kg: 79 }] });
    const theirs = log({
      profile: { ...DEFAULT_PROFILE, age: 60 },
      meals: [meal('a'), meal('b')],
      weights: [
        { date: '2026-12-19', kg: 81 },
        { date: '2026-12-20', kg: 80 },
      ],
    });
    const merged = mergeBackup(mine, theirs);
    expect(merged.meals.map((m) => m.title)).toEqual(['Edited here', 'Meal b']);
    expect(merged.exercises).toHaveLength(1);
    expect(merged.weights).toEqual([
      { date: '2026-12-19', kg: 81 },
      { date: '2026-12-20', kg: 79 },
    ]);
    expect(merged.profile?.age).toBe(DEFAULT_PROFILE.age);
  });

  it('takes the profile on a new phone', () => {
    const fresh: Log = { profile: DEFAULT_PROFILE, meals: [], exercises: [], weights: [], skippedDays: [] };
    expect(mergeBackup(fresh, log({ profile: { ...DEFAULT_PROFILE, age: 60 } })).profile?.age).toBe(60);
  });
});

describe('trimThumbnails', () => {
  it('keeps the newest pictures and every meal', () => {
    const meals = Array.from({ length: 5 }, (_, i) => meal(String(i), { loggedAt: `2026-12-1${i}T12:00:00.000Z` }));
    const out = trimThumbnails(meals, 2);
    expect(out).toHaveLength(5);
    expect(out.map((m) => Boolean(m.thumbnail))).toEqual([false, false, false, true, true]);
  });
});
