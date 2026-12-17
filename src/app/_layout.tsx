import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { StoreProvider, useStore } from '@/lib/store';
import { useColors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { state } = useStore();
  const segments = useSegments();
  const router = useRouter();
  const c = useColors();

  useEffect(() => {
    if (!state.loaded) return;
    SplashScreen.hideAsync().catch(() => {});
    const onWelcome = segments[0] === 'welcome';
    if (!state.profile && !onWelcome) router.replace('/welcome');
  }, [state.loaded, state.profile, segments, router]);

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Today' }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, title: 'Welcome' }} />
      <Stack.Screen name="add" options={{ presentation: 'modal', title: 'Add a meal' }} />
      <Stack.Screen name="review" options={{ title: 'Estimate' }} />
      <Stack.Screen name="meal/[id]" options={{ title: 'Meal' }} />
      <Stack.Screen name="exercise" options={{ presentation: 'modal', title: 'Add exercise' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StoreProvider>
        <StatusBar style="auto" />
        <Gate />
      </StoreProvider>
    </ThemeProvider>
  );
}
