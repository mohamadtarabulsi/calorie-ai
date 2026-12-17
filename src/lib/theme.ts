import { useColorScheme } from 'react-native';

const light = {
  bg: '#ffffff',
  surface: '#f4f4f5',
  text: '#0a0a0a',
  muted: '#66666d',
  line: '#e4e4e7',
  track: '#ebebed',
  primary: '#0a0a0a',
  onPrimary: '#ffffff',
  over: '#b42318',
};

const dark: typeof light = {
  bg: '#0b0b0c',
  surface: '#18181b',
  text: '#f4f4f5',
  muted: '#a1a1aa',
  line: '#2a2a2e',
  track: '#26262a',
  primary: '#f4f4f5',
  onPrimary: '#0b0b0c',
  over: '#f97066',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const type = {
  display: { fontSize: 44, fontWeight: '700' as const, letterSpacing: -1, fontVariant: ['tabular-nums' as const] },
  title: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 22 },
  label: { fontSize: 15, fontWeight: '500' as const },
  small: { fontSize: 13, lineHeight: 18 },
  number: { fontVariant: ['tabular-nums' as const] },
};

/** Width of the app column on wide screens, so the web version reads like the phone app. */
export const MAX_WIDTH = 560;
