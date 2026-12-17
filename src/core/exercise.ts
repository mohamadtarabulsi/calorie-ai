/**
 * MET values from the 2024 Adult Compendium of Physical Activities (Herrmann et al.).
 * One MET is resting energy use, about 1 kcal per kg per hour.
 */
export type Activity = { id: string; name: string; met: number };

export const ACTIVITIES: readonly Activity[] = [
  { id: 'walk_moderate', name: 'Walking, 3 mph', met: 3.5 },
  { id: 'walk_brisk', name: 'Walking, brisk 4 mph', met: 5.0 },
  { id: 'run_5mph', name: 'Running, 5 mph (12 min/mile)', met: 8.3 },
  { id: 'run_6mph', name: 'Running, 6 mph (10 min/mile)', met: 9.8 },
  { id: 'run_7_5mph', name: 'Running, 7.5 mph (8 min/mile)', met: 11.8 },
  { id: 'cycle_light', name: 'Cycling, 10 to 12 mph', met: 6.8 },
  { id: 'cycle_moderate', name: 'Cycling, 12 to 14 mph', met: 8.0 },
  { id: 'cycle_stationary', name: 'Stationary bike, moderate', met: 6.8 },
  { id: 'weights_moderate', name: 'Weight training, moderate', met: 3.5 },
  { id: 'weights_vigorous', name: 'Weight training, vigorous', met: 6.0 },
  { id: 'hiit', name: 'Circuit training or HIIT', met: 8.0 },
  { id: 'swim_moderate', name: 'Swimming laps, moderate', met: 5.8 },
  { id: 'elliptical', name: 'Elliptical, moderate', met: 5.0 },
  { id: 'rowing', name: 'Rowing machine, moderate', met: 7.0 },
  { id: 'yoga', name: 'Yoga (hatha)', met: 2.5 },
  { id: 'basketball', name: 'Basketball, game', met: 8.0 },
  { id: 'soccer', name: 'Soccer, casual', met: 7.0 },
  { id: 'hike', name: 'Hiking', met: 6.0 },
  { id: 'stairs', name: 'Stair climbing, moderate', met: 4.0 },
  { id: 'dance', name: 'Dancing, general', met: 5.0 },
];

export function findActivity(id: string): Activity | undefined {
  return ACTIVITIES.find((a) => a.id === id);
}

/**
 * Calories burned beyond resting. The daily target already counts resting burn, so the
 * resting MET is subtracted to avoid counting it twice: kcal = (MET - 1) x kg x hours.
 */
export function exerciseKcal(met: number, weightKg: number, minutes: number): number {
  if (met <= 1 || weightKg <= 0 || minutes <= 0) return 0;
  return Math.round((met - 1) * weightKg * (minutes / 60));
}
