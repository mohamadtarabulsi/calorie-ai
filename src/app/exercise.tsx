import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Field, Line, Row, Screen, Section, T } from '@/components/ui';
import { dayKey } from '@/core/dates';
import { ACTIVITIES, exerciseKcal } from '@/core/exercise';
import { DEFAULT_PROFILE } from '@/core/targets';
import { kcal } from '@/lib/format';
import { newId } from '@/lib/ids';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

export default function ExerciseScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const { state, dispatch } = useStore();
  const c = useColors();
  const [activityId, setActivityId] = useState(ACTIVITIES[1].id);
  const [minutes, setMinutes] = useState('30');

  const weightKg = state.profile?.weightKg ?? DEFAULT_PROFILE.weightKg;
  const activity = ACTIVITIES.find((a) => a.id === activityId) ?? ACTIVITIES[0];
  const mins = Math.min(600, Number(minutes) || 0);
  const burned = exerciseKcal(activity.met, weightKg, mins);

  const save = () => {
    if (mins <= 0) return;
    const now = new Date();
    dispatch({
      type: 'addExercise',
      exercise: { id: newId(), date: date ?? dayKey(now), loggedAt: now.toISOString(), activityId, minutes: mins, kcal: burned },
    });
    router.back();
  };

  return (
    <Screen
      edges={['left', 'right', 'bottom']}
      footer={<Button title={mins > 0 ? `Add ${kcal(burned)} calories` : 'Add'} onPress={save} disabled={mins <= 0} />}>
      <View style={{ marginTop: space.lg }}>
        <Field
          label="Minutes"
          value={minutes}
          onChangeText={(t) => setMinutes(t.replace(/[^0-9]/g, '').slice(0, 3))}
          keyboardType="number-pad"
        />
      </View>
      <T v="small" muted style={{ marginTop: space.sm }}>
        Counts only what you burn above resting, since your daily goal already includes resting.
      </T>

      <Section title="Activity">
        <Card style={{ paddingHorizontal: space.lg }}>
          {ACTIVITIES.map((a, i) => {
            const on = a.id === activityId;
            return (
              <View key={a.id}>
                {i > 0 ? <Line /> : null}
                <Row onPress={() => setActivityId(a.id)} accessibilityLabel={a.name}>
                  <T v={on ? 'label' : 'body'} style={{ flex: 1, color: on ? c.primary : c.text }}>
                    {a.name}
                  </T>
                  {on ? <Ionicons name="checkmark-circle" size={22} color={c.primary} /> : null}
                </Row>
              </View>
            );
          })}
        </Card>
      </Section>
    </Screen>
  );
}
