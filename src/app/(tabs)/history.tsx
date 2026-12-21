import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Bar, Card, Screen, Section, Segmented, T } from '@/components/ui';
import { WeightCard } from '@/components/weight-card';
import { dayKey, dayLabel, lastDays, shortWeekday } from '@/core/dates';
import { dailyKcalTarget } from '@/core/targets';
import { kcal } from '@/lib/format';
import { dayTotals, useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

const RANGES = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
] as const;

export default function HistoryScreen() {
  const { state } = useStore();
  const c = useColors();
  const [range, setRange] = useState<'7' | '30'>('7');
  if (!state.profile) return <Screen>{null}</Screen>;

  const today = dayKey();
  const goal = dailyKcalTarget(state.profile);
  const days = lastDays(today, Number(range)).map((date) => {
    const t = dayTotals(state, date);
    return { date, food: t.eaten.kcal, burned: t.burned, protein: t.eaten.protein, logged: t.meals.length > 0 };
  });
  const logged = days.filter((d) => d.logged);
  const avg = (f: (d: (typeof days)[number]) => number) => (logged.length ? logged.reduce((s, d) => s + f(d), 0) / logged.length : 0);
  const onTarget = logged.filter((d) => Math.abs(d.food - (goal + d.burned)) <= 0.1 * (goal + d.burned)).length;
  const peak = Math.max(goal * 1.25, ...days.map((d) => d.food));
  const chartHeight = 140;

  return (
    <Screen bottomSpace={48}>
      <T v="title" accessibilityRole="header" style={{ paddingTop: space.md, paddingBottom: space.lg }}>
        History
      </T>
      <Segmented options={RANGES} value={range} onChange={setRange} />

      <Card style={styles.stats}>
        <Stat label="Average a day" value={logged.length ? kcal(avg((d) => d.food)) : '-'} />
        <Stat label="Within 10% of goal" value={logged.length ? `${onTarget} of ${logged.length}` : '-'} />
        <Stat label="Protein a day" value={logged.length ? `${Math.round(avg((d) => d.protein))} g` : '-'} />
      </Card>

      <Card style={{ marginTop: 10, padding: space.lg }}>
        <View
          style={[styles.chart, { height: chartHeight }]}
          accessibilityLabel={`Calories eaten for each of the last ${range} days, against a goal of ${kcal(goal)}`}>
          <View style={[styles.goalLine, { bottom: (goal / peak) * chartHeight, borderColor: c.faint }]} />
          {days.map((d) => (
            <Pressable
              key={d.date}
              onPress={() => router.navigate({ pathname: '/', params: d.date === today ? {} : { date: d.date } })}
              accessibilityRole="button"
              accessibilityLabel={`${dayLabel(d.date, today)}: ${kcal(d.food)} calories`}
              style={styles.barSlot}>
              <View
                style={{
                  height: Math.max(d.logged ? 3 : 0, (d.food / peak) * chartHeight),
                  backgroundColor: d.food > goal + d.burned ? c.over : c.primary,
                  borderRadius: range === '7' ? 8 : 3,
                }}
              />
            </Pressable>
          ))}
        </View>
        {range === '7' ? (
          <View style={styles.labels}>
            {days.map((d) => (
              <T key={d.date} v="small" style={{ flex: 1, textAlign: 'center', color: c.faint }}>
                {shortWeekday(d.date)}
              </T>
            ))}
          </View>
        ) : null}
        <T v="small" muted style={{ marginTop: space.md }}>
          The dashed line is your goal of {kcal(goal)} calories. Red days went over.
        </T>
      </Card>

      <Section title="Weight">
        <WeightCard profile={state.profile} />
      </Section>

      <Section title="Days">
        {logged.length === 0 ? <T v="small" muted>No meals logged in this range yet.</T> : null}
        <View style={{ gap: 8 }}>
          {[...logged].reverse().map((d) => {
            const allowance = goal + d.burned;
            return (
              <Pressable
                key={d.date}
                accessibilityRole="button"
                onPress={() => router.navigate({ pathname: '/', params: d.date === today ? {} : { date: d.date } })}
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Card style={styles.dayRow}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={styles.dayHead}>
                      <T v="label">{dayLabel(d.date, today)}</T>
                      <T v="small" muted>
                        {kcal(d.food)} eaten{d.burned ? `, ${kcal(d.burned)} burned` : ''}
                      </T>
                    </View>
                    <Bar value={d.food} max={allowance} height={7} />
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </View>
      </Section>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T v="number" style={{ fontSize: 20 }}>
        {value}
      </T>
      <T v="small" muted>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: space.md, marginTop: space.lg, padding: space.lg },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  labels: { flexDirection: 'row', gap: 4, marginTop: space.xs },
  dayRow: { paddingHorizontal: 14, paddingVertical: 12 },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
