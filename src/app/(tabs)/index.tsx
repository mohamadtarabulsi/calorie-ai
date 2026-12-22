import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { DaySummary } from '@/components/day-summary';
import { Button, Card, Chip, Screen, Section, T } from '@/components/ui';
import { WeighInField } from '@/components/weight-card';
import { dayKey, dayLabel, dayOfMonth, longDate, shortWeekday, SLOT_LABELS, weekOf } from '@/core/dates';
import { findActivity } from '@/core/exercise';
import { goalOn, weighInDue } from '@/core/goal';
import { sumItems } from '@/core/nutrition';
import { macroTargets } from '@/core/targets';
import type { Exercise, Meal, Profile } from '@/core/types';
import { grams, kcal, plural, timeLabel } from '@/lib/format';
import { dayTotals, useStore } from '@/lib/store';
import { font, space, useColors } from '@/lib/theme';

export default function TodayScreen() {
  const { state, dispatch } = useStore();
  const params = useLocalSearchParams<{ date?: string }>();
  const today = dayKey();
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today;
  const c = useColors();

  if (!state.profile) return <Screen>{null}</Screen>;

  const target = macroTargets({ ...state.profile, kcalOverride: goalOn(state.profile, date) });
  const { eaten, burned, meals, exercises } = dayTotals(state, date);
  const loggedDays = new Set(state.meals.map((m) => m.date));
  const skipped = state.skippedDays.includes(date);
  const go = (d: string) => router.setParams({ date: d === today ? undefined : d });

  return (
    <Screen bottomSpace={48}>
      <View style={styles.header}>
        <T v="title" accessibilityRole="header">
          {date === today ? 'Today' : dayLabel(date, today)}
        </T>
        <T v="small" muted style={{ fontSize: 15, marginBottom: 6 }}>
          {longDate(date)}
        </T>
      </View>

      <View style={styles.week} accessibilityRole="tablist">
        {weekOf(date).map((d) => {
          const selected = d === date;
          const future = d > today;
          const logged = loggedDays.has(d);
          return (
            <Pressable
              key={d}
              accessibilityRole="tab"
              accessibilityState={{ selected, disabled: future }}
              accessibilityLabel={`${dayLabel(d, today)}${logged ? ', meals logged' : ''}`}
              disabled={future}
              onPress={() => go(d)}
              style={styles.day}>
              <T v="small" style={{ color: c.faint, fontSize: 12 }}>
                {shortWeekday(d)}
              </T>
              <View
                style={[
                  styles.dayCircle,
                  { backgroundColor: c.card, borderColor: c.line },
                  logged && { borderColor: c.primary },
                  selected && { backgroundColor: c.ink, borderColor: c.ink },
                ]}>
                <T
                  v="small"
                  style={{ fontFamily: font.extra, fontSize: 14, color: selected ? c.onInk : future ? c.faint : c.text }}>
                  {dayOfMonth(d)}
                </T>
              </View>
            </Pressable>
          );
        })}
      </View>

      <DaySummary eaten={eaten} burned={burned} target={target} />
      {date === today && state.profile.goalMove ? <GoalMoved profile={state.profile} move={state.profile.goalMove} /> : null}

      <Section title="Meals" right={meals.length ? <T v="small" muted>{plural(meals.length, 'logged', 'logged')}</T> : null}>
        {meals.length === 0 ? (
          <View style={[styles.empty, { borderColor: c.line }]}>
            <T v="label">Nothing logged{date === today ? ' yet today' : ''}</T>
            <T v="small" muted style={{ marginTop: 2 }}>
              Tap the green button to photograph or describe a meal.
            </T>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {meals.map((m) => (
              <MealCard key={m.id} meal={m} />
            ))}
          </View>
        )}
        {date < today && meals.length > 0 ? (
          <View style={{ marginTop: space.sm }}>
            {skipped ? (
              <T v="small" muted>
                This day is left out when your goal is worked out.
              </T>
            ) : null}
            <Button
              title={skipped ? 'Count this day again' : "I didn't log everything this day"}
              kind="plain"
              onPress={() => dispatch({ type: 'skipDay', date, skipped: !skipped })}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        ) : null}
      </Section>

      {date === today && weighInDue(state, state.profile, today) ? (
        <Section title="Weigh in">
          <Card style={{ padding: space.lg, gap: space.md }}>
            <T v="small" muted>
              Every few days, at the same time of day. Photo estimates miss, and your weight is how the app corrects your goal for it.
            </T>
            <WeighInField profile={state.profile} />
          </Card>
        </Section>
      ) : null}

      <Section
        title="Exercise"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add exercise"
            hitSlop={10}
            onPress={() => router.push({ pathname: '/exercise', params: { date } })}
            style={styles.addLink}>
            <Ionicons name="add" size={18} color={c.primary} />
            <T v="small" style={{ color: c.primary, fontFamily: font.extra }}>
              Add
            </T>
          </Pressable>
        }>
        {exercises.length === 0 ? (
          <T v="small" muted>
            Logged exercise raises the day's allowance.
          </T>
        ) : (
          <View style={{ gap: 8 }}>
            {exercises.map((e) => (
              <ExerciseCard key={e.id} exercise={e} />
            ))}
          </View>
        )}
      </Section>
    </Screen>
  );
}

function GoalMoved({ profile, move }: { profile: Profile; move: { from: number; to: number } }) {
  const { dispatch } = useStore();
  return (
    <Card style={{ marginTop: 10, padding: space.lg, gap: space.xs }}>
      <T v="label">
        Your goal is now {kcal(move.to)} a day. It was {kcal(move.from)}.
      </T>
      <T v="small" muted>
        Your weigh-ins and your log say you burn about {kcal(profile.measuredKcal ?? 0)} a day, counted the way your meals are. If your photo estimates run low, this
        number does too, so eating to it still works.
      </T>
      <Button title="Got it" kind="plain" onPress={() => dispatch({ type: 'setProfile', profile: { ...profile, goalMove: undefined } })} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

function MealCard({ meal }: { meal: Meal }) {
  const c = useColors();
  const total = sumItems(meal.items);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${meal.title}, ${SLOT_LABELS[meal.slot]}, ${kcal(total.kcal)} calories`}
      onPress={() => router.push(`/meal/${meal.id}`)}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Card style={styles.meal}>
        {meal.thumbnail ? (
          <Image source={{ uri: meal.thumbnail }} style={styles.thumb} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.thumb, { backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="restaurant-outline" size={22} color={c.muted} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1}>
            {meal.title}
          </T>
          <T v="small" muted style={{ marginTop: 1 }}>
            {SLOT_LABELS[meal.slot]}, {timeLabel(meal.loggedAt)}
          </T>
          <View style={styles.chips}>
            <Chip label={`P ${grams(total.protein)}`} color={c.proteinText} background={c.proteinSoft} />
            <Chip label={`C ${grams(total.carbs)}`} color={c.carbsText} background={c.carbsSoft} />
            <Chip label={`F ${grams(total.fat)}`} color={c.fatText} background={c.fatSoft} />
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="number" style={{ fontSize: 17 }}>
            {kcal(total.kcal)}
          </T>
          <T v="small" style={{ color: c.faint, fontSize: 12 }}>
            kcal
          </T>
        </View>
      </Card>
    </Pressable>
  );
}

function ExerciseCard({ exercise }: { exercise: Exercise }) {
  const c = useColors();
  return (
    <Card style={styles.meal}>
      <View style={[styles.exerciseIcon, { backgroundColor: c.primarySoft }]}>
        <Ionicons name="flame-outline" size={22} color={c.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="label" numberOfLines={1}>
          {findActivity(exercise.activityId)?.name ?? 'Exercise'}
        </T>
        <T v="small" muted>
          {plural(exercise.minutes, 'minute')}
        </T>
      </View>
      <T v="number" style={{ fontSize: 17, color: c.primary }}>
        +{kcal(exercise.kcal)}
      </T>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingTop: space.md },
  week: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 14, paddingBottom: 14 },
  day: { width: 42, alignItems: 'center', gap: 6 },
  dayCircle: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 22, padding: space.lg },
  meal: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  thumb: { width: 58, height: 58, borderRadius: 14 },
  exerciseIcon: { width: 58, height: 58, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 5, marginTop: 5 },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
