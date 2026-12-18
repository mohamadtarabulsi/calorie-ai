import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Screen, Section, T } from '@/components/ui';
import { dayKey, dayLabel, lastDays, weekOf } from '@/core/dates';
import { findActivity } from '@/core/exercise';
import { kcal, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

export default function ActivityScreen() {
  const { state } = useStore();
  const c = useColors();
  const today = dayKey();
  const week = new Set(weekOf(today).filter((d) => d <= today));
  const thisWeek = state.exercises.filter((e) => week.has(e.date));
  const burned = thisWeek.reduce((s, e) => s + e.kcal, 0);
  const minutes = thisWeek.reduce((s, e) => s + e.minutes, 0);
  const days = lastDays(today, 14)
    .reverse()
    .map((date) => ({ date, items: state.exercises.filter((e) => e.date === date) }))
    .filter((d) => d.items.length > 0);

  return (
    <Screen bottomSpace={48}>
      <T v="title" accessibilityRole="header" style={{ paddingTop: space.md, paddingBottom: space.lg }}>
        Exercise
      </T>

      <Card style={styles.summary}>
        <View style={{ flex: 1 }}>
          <T v="small" muted>
            Burned this week
          </T>
          <T v="display" style={{ color: c.primary }}>
            {kcal(burned)}
          </T>
          <T v="small" muted>
            kcal over {plural(minutes, 'active minute')}
          </T>
        </View>
        <View style={[styles.icon, { backgroundColor: c.primarySoft }]}>
          <Ionicons name="flame" size={30} color={c.primary} />
        </View>
      </Card>

      <Button title="Add exercise" icon="add" onPress={() => router.push('/exercise')} style={{ marginTop: space.md }} />

      <Section title="Last two weeks">
        {days.length === 0 ? (
          <T v="small" muted>
            Nothing logged yet. Exercise adds to the day's calorie allowance, counting only what you burn above resting.
          </T>
        ) : (
          <View style={{ gap: space.lg }}>
            {days.map((d) => (
              <View key={d.date} style={{ gap: 8 }}>
                <T v="small" muted>
                  {dayLabel(d.date, today)}
                </T>
                {d.items.map((e) => (
                  <Card key={e.id} style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <T v="label">{findActivity(e.activityId)?.name ?? 'Exercise'}</T>
                      <T v="small" muted>
                        {plural(e.minutes, 'minute')}
                      </T>
                    </View>
                    <T v="number" style={{ fontSize: 17, color: c.primary }}>
                      +{kcal(e.kcal)}
                    </T>
                  </Card>
                ))}
              </View>
            ))}
          </View>
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', padding: 18 },
  icon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
});
