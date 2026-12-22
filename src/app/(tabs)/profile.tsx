import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Backup } from '@/components/backup';
import { ProfileForm } from '@/components/profile-form';
import { Button, Card, Chip, Field, Screen, Section, T } from '@/components/ui';
import { dailyKcalTarget, macroTargets, maintenanceKcal } from '@/core/targets';
import { kcal } from '@/lib/format';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

const REPO = 'https://github.com/mohamadtarabulsi/calorie-ai';

export default function ProfileScreen() {
  const { state, dispatch } = useStore();
  const c = useColors();
  const [override, setOverride] = useState(state.profile?.kcalOverride ? String(state.profile.kcalOverride) : '');
  const [confirmClear, setConfirmClear] = useState(false);
  const profile = state.profile;
  if (!profile) return <Screen>{null}</Screen>;

  const latest = state.weights.at(-1);
  const formKey = `${latest?.date}-${latest?.kg}-${state.meals.length}`;
  const target = macroTargets(profile);

  return (
    <Screen bottomSpace={48}>
      <T v="title" accessibilityRole="header" style={{ paddingTop: space.md, paddingBottom: space.lg }}>
        Profile
      </T>

      <Card style={{ padding: 18, gap: space.xs }}>
        <T v="small" muted>
          Daily goal{profile.kcalOverride ? ', set by you' : ''}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <T v="display">{kcal(dailyKcalTarget(profile))}</T>
          <T v="label" muted>
            kcal
          </T>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
          <Chip label={`Protein ${target.protein} g`} color={c.proteinText} background={c.proteinSoft} />
          <Chip label={`Carbs ${target.carbs} g`} color={c.carbsText} background={c.carbsSoft} />
          <Chip label={`Fat ${target.fat} g`} color={c.fatText} background={c.fatSoft} />
        </View>
        {!profile.kcalOverride ? (
          <T v="small" muted style={{ marginTop: space.sm }}>
            You burn about {kcal(maintenanceKcal(profile))} a day (
            {profile.measuredKcal ? 'measured from your log and weigh-ins, checked once a week' : 'Mifflin-St Jeor resting rate times your activity'}).
            {profile.goal === 'lose' ? ' Eating 500 less loses about 1 lb a week.' : ''}
            {profile.goal === 'gain' ? ' Eating 300 more is a slow, mostly lean gain.' : ''}
          </T>
        ) : null}
      </Card>

      <Section title="About you">
        <Card style={{ padding: space.lg }}>
          {/* The key refills the form when a weigh-in or a restored backup changes the profile elsewhere. */}
          <ProfileForm key={formKey} value={profile} onChange={(p) => dispatch({ type: 'setProfile', profile: p })} />
        </Card>
      </Section>

      <Section title="Your own target">
        <View style={{ gap: space.sm }}>
          <Field
            label="Daily calories (leave empty to let the app work it out)"
            value={override}
            keyboardType="number-pad"
            onChangeText={(t) => {
              const clean = t.replace(/[^0-9]/g, '').slice(0, 4);
              setOverride(clean);
              const n = Number(clean);
              dispatch({ type: 'setProfile', profile: { ...profile, kcalOverride: n >= 800 ? n : undefined } });
            }}
          />
        </View>
      </Section>

      <Section title="How it works">
        <T v="small" muted>
          Photos and descriptions go to the server only to be estimated and are not stored there. Your log stays on this device. Estimates
          come from an AI model that names each food, guesses its weight and looks up typical nutrition, and the app checks that the
          numbers add up. Portions are the hardest part, so adjust the grams when you know better. Barcodes are looked up in Open Food Facts, which gets only the number.
        </T>
        <Button title="Code and accuracy results" kind="plain" onPress={() => Linking.openURL(REPO)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
      </Section>

      <Section title="Data">
        <Backup />
        <Button
          style={{ marginTop: space.lg }}
          title={confirmClear ? 'Tap again to delete everything' : 'Delete all data on this device'}
          kind="danger"
          onPress={() => {
            if (!confirmClear) return setConfirmClear(true);
            dispatch({ type: 'clear' });
          }}
        />
        {confirmClear ? (
          <T v="small" style={{ color: c.over, marginTop: space.sm }}>
            This removes your profile, meals, exercise and weigh-ins.
          </T>
        ) : null}
      </Section>
    </Screen>
  );
}
