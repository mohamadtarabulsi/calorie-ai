import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';

import { mergeBackup, trimThumbnails, type Log } from '@/core/backup';
import { dayKey } from '@/core/dates';
import { weeklyGoal } from '@/core/goal';
import { add, sumItems, ZERO } from '@/core/nutrition';
import type { Exercise, Meal, Nutrients, Profile, WeighIn } from '@/core/types';
import { withWeighIn } from '@/core/weight';

const STORAGE_KEY = 'calorie-ai/v1';
/** Where a log that can't be read is put aside, so the next save doesn't wipe it. */
const UNREADABLE_KEY = 'calorie-ai/unreadable';

export type State = {
  loaded: boolean;
  profile: Profile | null;
  meals: Meal[];
  exercises: Exercise[];
  /** One a day, oldest first. */
  weights: WeighIn[];
  /** Days the person said they didn't log in full, left out when the goal is worked out. */
  skippedDays: string[];
};

type Saved = Omit<State, 'loaded'> & { version: 1 };

export type Action =
  | { type: 'load'; saved: Partial<Saved> | null }
  | { type: 'setProfile'; profile: Profile }
  | { type: 'saveMeal'; meal: Meal }
  | { type: 'deleteMeal'; id: string }
  | { type: 'addExercise'; exercise: Exercise }
  | { type: 'deleteExercise'; id: string }
  | { type: 'weighIn'; weighIn: WeighIn }
  | { type: 'deleteWeighIn'; date: string }
  | { type: 'skipDay'; date: string; skipped: boolean }
  | { type: 'restore'; backup: Log }
  | { type: 'clear' };

export const initialState: State = { loaded: false, profile: null, meals: [], exercises: [], weights: [], skippedDays: [] };

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'load':
      return {
        loaded: true,
        profile: action.saved?.profile ?? null,
        meals: action.saved?.meals ?? [],
        exercises: action.saved?.exercises ?? [],
        weights: action.saved?.weights ?? [],
        skippedDays: action.saved?.skippedDays ?? [],
      };
    case 'setProfile':
      return { ...state, profile: action.profile };
    case 'saveMeal': {
      const exists = state.meals.some((m) => m.id === action.meal.id);
      return {
        ...state,
        meals: exists ? state.meals.map((m) => (m.id === action.meal.id ? action.meal : m)) : [...state.meals, action.meal],
      };
    }
    case 'deleteMeal':
      return { ...state, meals: state.meals.filter((m) => m.id !== action.id) };
    case 'addExercise':
      return { ...state, exercises: [...state.exercises, action.exercise] };
    case 'deleteExercise':
      return { ...state, exercises: state.exercises.filter((e) => e.id !== action.id) };
    case 'weighIn': {
      const weights = withWeighIn(state.weights, action.weighIn);
      // The newest weigh-in is also the weight the formula uses.
      const profile = state.profile && { ...state.profile, weightKg: weights[weights.length - 1].kg };
      return { ...state, weights, profile };
    }
    case 'deleteWeighIn':
      return { ...state, weights: state.weights.filter((w) => w.date !== action.date) };
    case 'skipDay': {
      const others = state.skippedDays.filter((d) => d !== action.date);
      return { ...state, skippedDays: action.skipped ? [...others, action.date] : others };
    }
    case 'restore':
      return { ...state, ...mergeBackup(state, action.backup) };
    case 'clear':
      return { ...initialState, loaded: true };
  }
}

export type DayTotals = { eaten: Nutrients; burned: number; meals: Meal[]; exercises: Exercise[] };

export function dayTotals(state: Pick<State, 'meals' | 'exercises'>, date: string): DayTotals {
  const meals = state.meals.filter((m) => m.date === date).sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  const exercises = state.exercises.filter((e) => e.date === date).sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  const eaten = meals.reduce((total, m) => add(total, sumItems(m.items)), ZERO);
  const burned = exercises.reduce((total, e) => total + e.kcal, 0);
  return { eaten, burned, meals, exercises };
}

const StoreContext = createContext<{ state: State; dispatch: (a: Action) => void } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(async (text) => {
        let saved: Saved | null = null;
        try {
          saved = text ? (JSON.parse(text) as Saved) : null;
        } catch {
          await AsyncStorage.setItem(UNREADABLE_KEY, text ?? '');
        }
        dispatch({ type: 'load', saved });
      })
      .catch(() => dispatch({ type: 'load', saved: null }));
  }, []);

  useEffect(() => {
    if (!state.loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const saved: Saved = {
        version: 1,
        profile: state.profile,
        meals: trimThumbnails(state.meals),
        exercises: state.exercises,
        weights: state.weights,
        skippedDays: state.skippedDays,
      };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
    }, 250);
  }, [state]);

  const { loaded, profile, meals, weights } = state;
  const autoGoal = profile?.autoGoal;
  // Not on every profile change: a half-typed height would go into the week's goal.
  useEffect(() => {
    const next = loaded && profile ? weeklyGoal(state, profile, dayKey()) : null;
    if (next) dispatch({ type: 'setProfile', profile: next });
  }, [loaded, meals, weights, autoGoal]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
