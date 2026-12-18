import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ProfileForm } from '@/components/profile-form';
import { Button, Card, Screen, Section, T } from '@/components/ui';
import { dailyKcalTarget, DEFAULT_PROFILE } from '@/core/targets';
import type { Profile } from '@/core/types';
import { kcal } from '@/lib/format';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

export default function WelcomeScreen() {
  const { dispatch } = useStore();
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const c = useColors();

  const start = (p: Profile) => {
    dispatch({ type: 'setProfile', profile: p });
    router.replace('/');
  };

  return (
    <Screen footer={<Button title={`Start with ${kcal(dailyKcalTarget(profile))} a day`} onPress={() => start(profile)} />}>
      <View style={{ paddingTop: space.xxl, gap: space.md }}>
        <View style={[styles.logo, { backgroundColor: c.primary }]}>
          <Ionicons name="camera" size={28} color={c.onPrimary} />
        </View>
        <T v="title" accessibilityRole="header" style={{ fontSize: 34, lineHeight: 40 }}>
          Calorie AI
        </T>
        <T>Take a photo of a meal and get its calories, protein, carbs and fat in a few seconds. Fix any portion before you save it.</T>
        <T muted>A few details set your daily goal. They stay on this device.</T>
      </View>

      <Section title="About you">
        <Card style={{ padding: space.lg }}>
          <ProfileForm value={profile} onChange={setProfile} />
        </Card>
      </Section>

      <Button title="Skip and use 2,000 a day" kind="plain" onPress={() => start({ ...DEFAULT_PROFILE, kcalOverride: 2000 })} style={{ marginTop: space.lg }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
