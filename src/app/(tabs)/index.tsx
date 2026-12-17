import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { DaySummary } from '@/components/day-summary';
import { Button, Line, Row, Screen, Section, T } from '@/components/ui';
import { addDays, dayKey, dayLabel, SLOT_LABELS } from '@/core/dates';
import { findActivity } from '@/core/exercise';
import { sumItems } from '@/core/nutrition';
import { macroTargets } from '@/core/targets';
import type { Meal } from '@/core/types';
import { kcal, plural } from '@/lib/format';
import { dayTotals, useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

export default function TodayScreen() {
  const { state } = useStore();
  const params = useLocalSearchParams<{ date?: string }>();
  const today = dayKey();
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today;
  const c = useColors();

  if (!state.profile) return <Screen>{null}</Screen>;

  const target = macroTargets(state.profile);
  const { eaten, burned, meals, exercises } = dayTotals(state, date);
  const go = (d: string) => router.setParams({ date: d === today ? undefined : d });

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => go(addDays(date, -1))} hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={c.text} />
        </Pressable>
        <T v="title" accessibilityRole="header">
          {dayLabel(date, today)}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next day"
          disabled={date >= today}
          onPress={() => go(addDays(date, 1))}
          hitSlop={12}
          style={{ opacity: date >= today ? 0.25 : 1 }}>
          <Ionicons name="chevron-forward" size={22} color={c.text} />
        </Pressable>
      </View>

      <DaySummary eaten={eaten} burned={burned} target={target} />

      <View style={styles.actions}>
        <Button title="Add a meal" onPress={() => router.push({ pathname: '/add', params: { date } })} style={{ flex: 1 }} />
        <Button
          title="Add exercise"
          kind="secondary"
          onPress={() => router.push({ pathname: '/exercise', params: { date } })}
          style={{ flex: 1 }}
        />
      </View>

      <Section title="Meals">
        {meals.length === 0 ? (
          <T muted>Nothing logged{date === today ? ' yet today' : ''}. Take a photo of your next meal, or describe it.</T>
        ) : (
          meals.map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Line /> : null}
              <MealRow meal={m} />
            </View>
          ))
        )}
      </Section>

      {exercises.length > 0 ? (
        <Section title="Exercise">
          {exercises.map((e, i) => (
            <View key={e.id}>
              {i > 0 ? <Line /> : null}
              <Row>
                <View style={{ flex: 1 }}>
                  <T>{findActivity(e.activityId)?.name ?? 'Exercise'}</T>
                  <T v="small" muted>
                    {plural(e.minutes, 'minute')}
                  </T>
                </View>
                <T style={{ fontVariant: ['tabular-nums'] }}>{kcal(e.kcal)}</T>
              </Row>
            </View>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

function MealRow({ meal }: { meal: Meal }) {
  const c = useColors();
  const total = sumItems(meal.items);
  return (
    <Row onPress={() => router.push(`/meal/${meal.id}`)} accessibilityLabel={`${meal.title}, ${kcal(total.kcal)} calories`}>
      {meal.thumbnail ? (
        <Image source={{ uri: meal.thumbnail }} style={styles.thumb} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.thumb, { backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }]}>
          <Ionicons name="restaurant-outline" size={18} color={c.muted} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T numberOfLines={1}>{meal.title}</T>
        <T v="small" muted>
          {SLOT_LABELS[meal.slot]}, {plural(meal.items.length, 'item')}
        </T>
      </View>
      <T style={{ fontVariant: ['tabular-nums'] }}>{kcal(total.kcal)}</T>
    </Row>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.lg },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.xl },
  thumb: { width: 48, height: 48, borderRadius: 8 },
});
