import AsyncStorage from '@react-native-async-storage/async-storage';
import { Session } from '@supabase/supabase-js';
import { SplashScreen, useRouter, useSegments } from 'expo-router';
import {
  PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import { supabase } from '../lib/supabase';

const AuthContext = createContext<{
  session: Session | null;
  loading: boolean;
}>({
  session: null,
  loading: true,
});

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const segments = useSegments();
  const router = useRouter();

  const loadSession = useCallback(async () => {
    const {
      data: { session: activeSession },
      error,
    } = await supabase.auth.getSession();

    if (!error) {
      setSession(activeSession);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    SplashScreen.preventAutoHideAsync();
    loadSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (_event, nextSession) => {
        setSession(nextSession);
        if (nextSession) {
          await AsyncStorage.setItem('supabase_session', JSON.stringify(nextSession));
        } else {
          await AsyncStorage.removeItem('supabase_session');
        }
      }
    );

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [loadSession]);

  useEffect(() => {
    const inAuthGroup = segments[0] === '(auth)';

    if (!loading) {
      if (!session && !inAuthGroup) {
        router.replace('/(auth)/sign-in');
      } else if (session && inAuthGroup) {
        router.replace('/(tabs)');
      }
    }
  }, [loading, session, segments, router]);

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync();
    }
  }, [loading]);

  return (
    <AuthContext.Provider value={{ session, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
