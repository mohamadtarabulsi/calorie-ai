import { z } from 'zod';

import type { Exercise, Meal, Profile, WeighIn } from './types';
import { withWeighIn } from './weight';

export type Log = { profile: Profile | null; meals: Meal[]; exercises: Exercise[]; weights: WeighIn[]; skippedDays: string[] };

const APP = 'calorie-ai';
/** Photos kept in the log. Older meals keep everything but the picture. */
export const MAX_THUMBNAILS = 100;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.iso.datetime();
const amount = z.number().nonnegative().finite();

const ItemSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  grams: amount,
  per100g: z.object({ kcal: amount, protein: amount, carbs: amount, fat: amount }),
  confidence: z.enum(['low', 'medium', 'high']),
});

const LogSchema = z.object({
  profile: z
    .object({
      sex: z.enum(['female', 'male']),
      age: z.number().min(1).max(130),
      heightCm: z.number().min(50).max(300),
      weightKg: z.number().min(10).max(700),
      activity: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']),
      goal: z.enum(['lose', 'maintain', 'gain']),
      units: z.enum(['metric', 'imperial']),
      kcalOverride: z.number().positive().optional(),
      measuredKcal: z.number().positive().optional(),
      measuredOn: day.optional(),
      autoGoal: z.boolean().optional(),
      emptyPlateG: amount.optional(),
      goalMove: z.object({ from: amount, to: amount }).optional(),
      pastGoals: z.array(z.object({ until: day, kcal: amount })).optional(),
    })
    .nullable(),
  meals: z.array(
    z.object({
      id: z.string().min(1),
      date: day,
      loggedAt: time,
      slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
      title: z.string(),
      items: z.array(ItemSchema),
      source: z.enum(['photo', 'text', 'sample', 'barcode', 'repeat']),
      // Only a picture inside the file. A web address here would be fetched every time the log is opened.
      thumbnail: z
        .string()
        .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
        .optional()
        .catch(undefined),
      notes: z.string().optional(),
      model: z.string().optional(),
    }),
  ),
  exercises: z.array(
    z.object({ id: z.string().min(1), date: day, loggedAt: time, activityId: z.string(), minutes: amount, kcal: amount }),
  ),
  weights: z.array(z.object({ date: day, kg: z.number().min(10).max(700) })).default([]),
  skippedDays: z.array(day).default([]),
});

const FileSchema = LogSchema.extend({ app: z.literal(APP), version: z.literal(1) });

export const backupName = (today: string) => `calorie-ai-backup-${today}.json`;

export function writeBackup(log: Log): string {
  const { profile, meals, exercises, weights, skippedDays } = log;
  return JSON.stringify({ app: APP, version: 1, profile, meals, exercises, weights, skippedDays });
}

/** Reads a backup file. Throws a message fit to show when the file isn't one. */
export function readBackup(text: string): Log {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Calorie AI backup.");
  }
  const parsed = FileSchema.safeParse(data);
  if (!parsed.success) {
    const isOurs = typeof data === 'object' && data !== null && (data as { app?: unknown }).app === APP;
    throw new Error(isOurs ? 'That backup is damaged, so nothing was restored.' : "That file isn't a Calorie AI backup.");
  }
  const { profile, meals, exercises, weights, skippedDays } = parsed.data;
  return { profile, meals, exercises, weights, skippedDays };
}

const addMissing = <X extends { id: string }>(mine: readonly X[], theirs: readonly X[]) => {
  const have = new Set(mine.map((x) => x.id));
  return [...mine, ...theirs.filter((x) => !have.has(x.id))];
};

/**
 * Adds a backup to the log on this device. Nothing already here is removed or changed. The
 * backup's profile is taken only when this device has nothing logged yet.
 */
export function mergeBackup(mine: Log, backup: Log): Log {
  const empty = mine.meals.length + mine.exercises.length + mine.weights.length === 0;
  return {
    profile: empty ? (backup.profile ?? mine.profile) : (mine.profile ?? backup.profile),
    meals: addMissing(mine.meals, backup.meals),
    exercises: addMissing(mine.exercises, backup.exercises),
    weights: mine.weights.reduce(withWeighIn, backup.weights),
    skippedDays: [...new Set([...mine.skippedDays, ...backup.skippedDays])],
  };
}

/**
 * Drops the pictures of all but the newest meals. Phones refuse to read back a saved value over
 * about 2 MB, and browsers stop saving at about 5 MB, which a year of photos would pass.
 */
export function trimThumbnails(meals: readonly Meal[], keep = MAX_THUMBNAILS): Meal[] {
  const withPhoto = meals.filter((m) => m.thumbnail).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  if (withPhoto.length <= keep) return [...meals];
  const old = new Set(withPhoto.slice(keep).map((m) => m.id));
  return meals.map((m) => (old.has(m.id) ? { ...m, thumbnail: undefined } : m));
}
