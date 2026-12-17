import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';

import { add, sumItems, ZERO } from '@/core/nutrition';
import type { Exercise, Meal, Nutrients, Profile } from '@/core/types';

const STORAGE_KEY = 'calorie-ai/v1';

export type State = {
  loaded: boolean;
  profile: Profile | null;
  meals: Meal[];
  exercises: Exercise[];
};

type Saved = Omit<State, 'loaded'> & { version: 1 };

export type Action =
  | { type: 'load'; saved: Partial<Saved> | null }
  | { type: 'setProfile'; profile: Profile }
  | { type: 'saveMeal'; meal: Meal }
  | { type: 'deleteMeal'; id: string }
  | { type: 'addExercise'; exercise: Exercise }
  | { type: 'deleteExercise'; id: string }
  | { type: 'clear' };

export const initialState: State = { loaded: false, profile: null, meals: [], exercises: [] };

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'load':
      return {
        loaded: true,
        profile: action.saved?.profile ?? null,
        meals: action.saved?.meals ?? [],
        exercises: action.saved?.exercises ?? [],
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
      .then((text) => dispatch({ type: 'load', saved: text ? (JSON.parse(text) as Saved) : null }))
      .catch(() => dispatch({ type: 'load', saved: null }));
  }, []);

  useEffect(() => {
    if (!state.loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const saved: Saved = { version: 1, profile: state.profile, meals: state.meals, exercises: state.exercises };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
    }, 250);
  }, [state]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
