import { Nunito_500Medium } from '@expo-google-fonts/nunito/500Medium';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { Nunito_900Black } from '@expo-google-fonts/nunito/900Black';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { StoreProvider, useStore } from '@/lib/store';
import { font, useColors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { state } = useStore();
  const segments = useSegments();
  const router = useRouter();
  const c = useColors();

  useEffect(() => {
    if (!state.loaded || !fontsReady) return;
    SplashScreen.hideAsync().catch(() => {});
    const onWelcome = segments[0] === 'welcome';
    if (!state.profile && !onWelcome) router.replace('/welcome');
  }, [state.loaded, fontsReady, state.profile, segments, router]);

  if (!fontsReady) return null;

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerTitleStyle: { fontFamily: font.black, fontSize: 18 },
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Today' }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, title: 'Welcome' }} />
      <Stack.Screen name="add" options={{ presentation: 'modal', title: 'Add a meal' }} />
      <Stack.Screen name="scan" options={{ presentation: 'modal', title: 'Scan a barcode' }} />
      <Stack.Screen name="review" options={{ title: 'Estimate', headerShown: false }} />
      <Stack.Screen name="meal/[id]" options={{ title: 'Meal' }} />
      <Stack.Screen name="exercise" options={{ presentation: 'modal', title: 'Add exercise' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  // On a font error the app still opens, in the system font.
  const [loaded, error] = useFonts({ Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black });
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StoreProvider>
        <StatusBar style="auto" />
        <Gate fontsReady={loaded || !!error} />
      </StoreProvider>
    </ThemeProvider>
  );
}
