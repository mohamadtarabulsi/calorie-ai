import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Line, Row, Screen, Section, Segmented, T } from '@/components/ui';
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
    <Screen>
      <T v="title" accessibilityRole="header" style={{ paddingVertical: space.lg }}>
        History
      </T>
      <Segmented options={RANGES} value={range} onChange={setRange} />

      <View style={styles.stats}>
        <Stat label="Average a day" value={logged.length ? kcal(avg((d) => d.food)) : '-'} />
        <Stat label="Days within 10%" value={logged.length ? `${onTarget} of ${logged.length}` : '-'} />
        <Stat label="Protein a day" value={logged.length ? `${Math.round(avg((d) => d.protein))} g` : '-'} />
      </View>

      <View
        style={[styles.chart, { height: chartHeight }]}
        accessibilityLabel={`Calories eaten for each of the last ${range} days, against a goal of ${kcal(goal)}`}>
        <View style={[styles.goalLine, { bottom: (goal / peak) * chartHeight, borderColor: c.muted }]} />
        {days.map((d) => (
          <Pressable
            key={d.date}
            onPress={() => router.navigate({ pathname: '/', params: d.date === today ? {} : { date: d.date } })}
            accessibilityRole="button"
            accessibilityLabel={`${dayLabel(d.date, today)}: ${kcal(d.food)} calories`}
            style={styles.barSlot}>
            <View
              style={{
                height: Math.max(d.logged ? 2 : 0, (d.food / peak) * chartHeight),
                backgroundColor: d.food > goal + d.burned ? c.over : c.primary,
                borderRadius: 3,
              }}
            />
          </Pressable>
        ))}
      </View>
      {range === '7' ? (
        <View style={styles.labels}>
          {days.map((d) => (
            <T key={d.date} v="small" muted style={{ flex: 1, textAlign: 'center' }}>
              {shortWeekday(d.date)}
            </T>
          ))}
        </View>
      ) : null}
      <T v="small" muted style={{ marginTop: space.sm }}>
        The dashed line is your goal of {kcal(goal)} calories.
      </T>

      <Section title="Days">
        {logged.length === 0 ? <T muted>No meals logged in this range yet.</T> : null}
        {[...logged].reverse().map((d, i) => (
          <View key={d.date}>
            {i > 0 ? <Line /> : null}
            <Row onPress={() => router.navigate({ pathname: '/', params: d.date === today ? {} : { date: d.date } })}>
              <T style={{ flex: 1 }}>{dayLabel(d.date, today)}</T>
              <T muted style={{ fontVariant: ['tabular-nums'] }}>
                {kcal(d.food)}
                {d.burned ? ` eaten, ${kcal(d.burned)} burned` : ''}
              </T>
            </Row>
          </View>
        ))}
      </Section>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T v="heading" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
      <T v="small" muted>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: space.md, marginTop: space.xl },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, marginTop: space.xl },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  labels: { flexDirection: 'row', gap: 3, marginTop: space.xs },
});
