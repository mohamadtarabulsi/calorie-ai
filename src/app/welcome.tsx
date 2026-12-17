import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ProfileForm } from '@/components/profile-form';
import { Button, Screen, Section, T } from '@/components/ui';
import { dailyKcalTarget, DEFAULT_PROFILE } from '@/core/targets';
import type { Profile } from '@/core/types';
import { kcal } from '@/lib/format';
import { useStore } from '@/lib/store';
import { space } from '@/lib/theme';

export default function WelcomeScreen() {
  const { dispatch } = useStore();
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);

  const start = (p: Profile) => {
    dispatch({ type: 'setProfile', profile: p });
    router.replace('/');
  };

  return (
    <Screen footer={<Button title={`Start with ${kcal(dailyKcalTarget(profile))} a day`} onPress={() => start(profile)} />}>
      <View style={{ paddingTop: space.xxl, gap: space.md }}>
        <T v="title" accessibilityRole="header" style={{ fontSize: 30 }}>
          Calorie AI
        </T>
        <T>Take a photo of a meal and get its calories, protein, carbs and fat in a few seconds. Fix any portion before you save it.</T>
        <T muted>A few details set your daily goal. They stay on this device.</T>
      </View>

      <Section title="About you">
        <ProfileForm value={profile} onChange={setProfile} />
      </Section>

      <Button title="Skip and use 2,000 a day" kind="plain" onPress={() => start({ ...DEFAULT_PROFILE, kcalOverride: 2000 })} style={{ marginTop: space.lg }} />
    </Screen>
  );
}
