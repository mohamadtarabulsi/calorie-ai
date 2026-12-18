import { useColorScheme } from 'react-native';

const light = {
  bg: '#f4f5f7',
  card: '#ffffff',
  /** Inputs, steppers and other controls inside a card. */
  surface: '#f1f2f4',
  text: '#15171b',
  muted: '#6b7079',
  faint: '#a0a5ad',
  line: '#eceef1',
  track: '#eef0f3',
  primary: '#1f9d63',
  onPrimary: '#ffffff',
  primarySoft: '#e6f4ed',
  primaryText: '#1a5c3e',
  ink: '#15171b',
  onInk: '#ffffff',
  over: '#d93d42',
  overSoft: '#fdecec',
  protein: '#e5484d',
  carbs: '#f0a020',
  fat: '#3b7cf6',
  proteinSoft: '#fdecec',
  carbsSoft: '#fdf3e1',
  fatSoft: '#e8f0fe',
  proteinText: '#c22f35',
  carbsText: '#9a6106',
  fatText: '#2458c4',
};

const dark: typeof light = {
  bg: '#0f1113',
  card: '#1a1d21',
  surface: '#24282d',
  text: '#f2f3f5',
  muted: '#9aa1ab',
  faint: '#646b75',
  line: '#272b31',
  track: '#2a2e34',
  primary: '#2cb574',
  onPrimary: '#ffffff',
  primarySoft: '#173126',
  primaryText: '#8fdcb5',
  ink: '#f2f3f5',
  onInk: '#0f1113',
  over: '#f06a6e',
  overSoft: '#3a1d1f',
  protein: '#f2666b',
  carbs: '#f5b041',
  fat: '#5b93f8',
  proteinSoft: '#3a1d1f',
  carbsSoft: '#3a2c12',
  fatSoft: '#182a4a',
  proteinText: '#f59a9d',
  carbsText: '#f5c56e',
  fatText: '#9cbdfb',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export type Macro = 'protein' | 'carbs' | 'fat';

export function macroColors(c: Colors, m: Macro) {
  return { color: c[m], soft: c[`${m}Soft`], text: c[`${m}Text`] };
}

/** Nunito, loaded in the root layout. Each weight is its own family so Android and web match. */
export const font = {
  medium: 'Nunito_500Medium',
  semibold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  extra: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { card: 22, control: 14, chip: 8 } as const;

const tabular = { fontVariant: ['tabular-nums' as const] };

export const type = {
  display: { fontFamily: font.black, fontSize: 44, lineHeight: 50, letterSpacing: -1.5, ...tabular },
  title: { fontFamily: font.black, fontSize: 30, lineHeight: 38, letterSpacing: -0.5 },
  heading: { fontFamily: font.black, fontSize: 19, lineHeight: 25 },
  label: { fontFamily: font.extra, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: font.bold, fontSize: 13.5, lineHeight: 18 },
  number: { fontFamily: font.black, ...tabular },
};

/** Width of the app column on wide screens, so the web version reads like the phone app. */
export const MAX_WIDTH = 560;
