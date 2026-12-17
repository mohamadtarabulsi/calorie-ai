/**
 * MET values from the 2024 Adult Compendium of Physical Activities (Herrmann et al., 2024),
 * https://pacompendium.com. Each entry keeps its Compendium activity code.
 * One MET is resting energy use, about 1 kcal per kg per hour.
 */
export type Activity = { id: string; name: string; met: number; code: string };

export const ACTIVITIES: readonly Activity[] = [
  { id: 'walk_moderate', name: 'Walking, about 3 mph', met: 3.8, code: '17190' },
  { id: 'walk_brisk', name: 'Walking, brisk, 3.5 to 3.9 mph', met: 4.8, code: '17200' },
  { id: 'walk_very_brisk', name: 'Walking, very brisk, 4 mph', met: 5.5, code: '17220' },
  { id: 'hike', name: 'Hiking, normal pace', met: 5.3, code: '17082' },
  { id: 'run_5mph', name: 'Running, 5 mph (12 min/mile)', met: 8.5, code: '12030' },
  { id: 'run_6mph', name: 'Running, 6 mph (10 min/mile)', met: 9.3, code: '12050' },
  { id: 'run_7_5mph', name: 'Running, 7.5 mph (8 min/mile)', met: 11.8, code: '12080' },
  { id: 'cycle_light', name: 'Cycling, 10 to 12 mph', met: 6.8, code: '01020' },
  { id: 'cycle_moderate', name: 'Cycling, 12 to 14 mph', met: 8.0, code: '01030' },
  { id: 'cycle_stationary', name: 'Stationary bike', met: 6.8, code: '01200' },
  { id: 'spin', name: 'Spin class', met: 9.0, code: '01270' },
  { id: 'weights_moderate', name: 'Weight training, 8 to 15 reps', met: 3.5, code: '02054' },
  { id: 'weights_vigorous', name: 'Weight training, heavy', met: 6.0, code: '02050' },
  { id: 'hiit', name: 'Interval training (HIIT), moderate', met: 7.0, code: '02210' },
  { id: 'elliptical', name: 'Elliptical, moderate', met: 5.0, code: '02048' },
  { id: 'rowing', name: 'Rowing machine, moderate', met: 5.0, code: '02071' },
  { id: 'stairs', name: 'Stair climbing', met: 6.8, code: '17131' },
  { id: 'swim_moderate', name: 'Swimming laps, easy pace', met: 5.8, code: '18240' },
  { id: 'yoga', name: 'Yoga (hatha)', met: 2.3, code: '02150' },
  { id: 'zumba', name: 'Zumba class', met: 6.5, code: '02310' },
  { id: 'basketball', name: 'Basketball, game', met: 8.0, code: '15040' },
  { id: 'soccer', name: 'Soccer, casual', met: 7.0, code: '15610' },
  { id: 'tennis', name: 'Tennis, singles', met: 8.0, code: '15690' },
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
