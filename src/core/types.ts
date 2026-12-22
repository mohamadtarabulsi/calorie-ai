/** Energy in kcal, macros in grams. */
export type Nutrients = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type Confidence = 'low' | 'medium' | 'high';

/** One food on the plate. Nutrition is stored per 100 g so a portion edit rescales everything. */
export type FoodItem = {
  id: string;
  name: string;
  grams: number;
  per100g: Nutrients;
  confidence: Confidence;
};

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type MealSource = 'photo' | 'text' | 'sample' | 'barcode' | 'repeat';

export type Meal = {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** ISO timestamp of when it was logged. */
  loggedAt: string;
  slot: MealSlot;
  title: string;
  items: FoodItem[];
  source: MealSource;
  /** Small JPEG data URI kept for the history list. */
  thumbnail?: string;
  notes?: string;
  model?: string;
};

export type Exercise = {
  id: string;
  date: string;
  loggedAt: string;
  activityId: string;
  minutes: number;
  /** Calories burned on top of resting burn. */
  kcal: number;
};

/** Body weight on one day. */
export type WeighIn = { date: string; kg: number };

export type Sex = 'female' | 'male';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Goal = 'lose' | 'maintain' | 'gain';
export type Units = 'metric' | 'imperial';

export type Profile = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: Goal;
  units: Units;
  /** When set, replaces the computed daily calorie target. */
  kcalOverride?: number;
  /** Daily burn measured from the log and weigh-ins. When set, replaces the formula's. */
  measuredKcal?: number;
  /** Day measuredKcal was last worked out. */
  measuredOn?: string;
  /** False keeps the goal on the formula. Otherwise it follows the measured burn once a week. */
  autoGoal?: boolean;
  /** Weight of the person's usual empty plate, taken off what the scale shows. */
  emptyPlateG?: number;
  /** The last weekly move of the daily goal, until the person has seen it. */
  goalMove?: { from: number; to: number };
  /** Goals from before each weekly move, oldest first, each used for days before `until`. */
  pastGoals?: { until: string; kcal: number }[];
};

/** What the server returns for one analyzed meal. */
export type AnalysisResult = {
  isFood: boolean;
  title: string;
  items: FoodItem[];
  notes: string;
  /** Fixes applied while checking the model's numbers. */
  warnings: string[];
  model: string;
};
