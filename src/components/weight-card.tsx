import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line as SvgLine } from 'react-native-svg';

import { addDays, dayKey, dayLabel } from '@/core/dates';
import { formulaKcal, kgToLb, lbToKg } from '@/core/targets';
import type { Profile, WeighIn } from '@/core/types';
import { measuredBurn, weightTrend, WINDOW_DAYS } from '@/core/weight';
import { kcal } from '@/lib/format';
import { dayTotals, useStore, type State } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

import { Button, Card, Field, T } from './ui';

const CHART_HEIGHT = 110;
const DOT = 4;

/** Weigh-ins, their trend, and the daily burn they imply together with the food log. */
export function WeightCard({ profile }: { profile: Profile }) {
  const { state, dispatch } = useStore();
  const [text, setText] = useState('');
  const today = dayKey();
  const imperial = profile.units === 'imperial';
  const unit = imperial ? 'lb' : 'kg';
  const show = (kg: number) => (imperial ? kgToLb(kg) : kg).toFixed(1);

  const typed = Number(text.replace(',', '.'));
  const kg = imperial ? lbToKg(typed) : typed;
  const valid = text !== '' && kg >= 20 && kg <= 400;
  const latest = state.weights.at(-1);

  const save = () => {
    if (!valid) return;
    dispatch({ type: 'weighIn', weighIn: { date: today, kg: Math.round(kg * 100) / 100 } });
    setText('');
  };

  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Field
            label={`Weight today (${unit})`}
            placeholder={show(latest?.kg ?? profile.weightKg)}
            value={text}
            onChangeText={(t) => setText(t.replace(/[^\d.,]/g, '').slice(0, 5))}
            keyboardType="decimal-pad"
            onSubmitEditing={save}
          />
        </View>
        <Button title="Save" kind="secondary" onPress={save} disabled={!valid} style={{ minHeight: 48, borderRadius: 14, paddingHorizontal: 18 }} />
      </View>

      {latest ? (
        <View>
          <WeightChart weights={state.weights.filter((w) => w.date > addDays(latest.date, -90))} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm }}>
            <T v="small" muted>
              {dayLabel(latest.date, today)}: {show(latest.kg)} {unit}
            </T>
            <Button title="Remove" kind="plain" accessibilityLabel="Remove the latest weigh-in" onPress={() => dispatch({ type: 'deleteWeighIn', date: latest.date })} />
          </View>
        </View>
      ) : null}

      <BurnFromLog state={state} profile={profile} today={today} unit={unit} show={show} />
    </Card>
  );
}

function BurnFromLog({
  state,
  profile,
  today,
  unit,
  show,
}: {
  state: State;
  profile: Profile;
  today: string;
  unit: string;
  show: (kg: number) => string;
}) {
  const { dispatch } = useStore();
  const setMeasured = (measuredKcal: number | undefined) => dispatch({ type: 'setProfile', profile: { ...profile, measuredKcal } });
  const end = state.weights.at(-1)?.date ?? today;
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(end, -i)).map((date) => {
    const t = dayTotals(state, date);
    return { date, kcal: t.eaten.kcal, exercise: t.burned };
  });
  const formula = formulaKcal(profile);
  const burn = measuredBurn({ weights: state.weights, days, today, formulaKcal: formula });

  if (!burn.ready) {
    return (
      <View style={{ gap: 2 }}>
        <T v="label">Your real daily burn</T>
        <T v="small" muted>
          Weigh-ins and your food log together show what you burn, which beats a formula. {burn.need}
        </T>
      </View>
    );
  }
  const change = Number(show(Math.abs(burn.changeKg)));
  const inUse = profile.measuredKcal !== undefined && Math.abs(profile.measuredKcal - burn.kcal) < 50;
  return (
    <View style={{ gap: space.xs }}>
      <T v="label">
        You burn about {kcal(burn.kcal)} kcal a day, give or take {kcal(burn.plusMinus)}
      </T>
      <T v="small" muted>
        {change === 0 ? 'Your weight held steady' : `You ${burn.changeKg < 0 ? 'lost' : 'gained'} about ${change} ${unit}`} over {burn.days} days of logged
        food. The formula says {kcal(Math.round(formula / 10) * 10)}. This one is counted in your own logged calories, so estimates that always run a little low or high
        cancel out.
      </T>
      {profile.kcalOverride ? (
        <T v="small" muted>
          Your goal is one you set yourself, so this doesn't change it.
        </T>
      ) : inUse ? (
        <Button title="In use for your goal. Go back to the formula" kind="plain" onPress={() => setMeasured(undefined)} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <Button title={`Set my goal from ${kcal(burn.kcal)}`} kind="secondary" onPress={() => setMeasured(burn.kcal)} style={{ marginTop: space.sm }} />
      )}
    </View>
  );
}

function WeightChart({ weights }: { weights: readonly WeighIn[] }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const time = (key: string) => Date.parse(`${key}T00:00:00Z`);
  const first = weights[0].date;
  const last = weights[weights.length - 1].date;
  const trend = weightTrend(weights);
  const values = [...weights.map((w) => w.kg), trend.at(first), trend.at(last)];
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  // At least 2 kg tall, so ordinary daily swings don't look like a cliff.
  const half = Math.max(1, (Math.max(...values) - Math.min(...values)) / 2);
  const pad = DOT + 1;
  const x = (key: string) => (first === last ? width / 2 : pad + ((time(key) - time(first)) / (time(last) - time(first))) * (width - 2 * pad));
  const y = (kg: number) => pad + ((middle + half - kg) / (2 * half)) * (CHART_HEIGHT - 2 * pad);

  return (
    <View
      style={{ height: CHART_HEIGHT }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`Weight from ${dayLabel(first)} to ${dayLabel(last)}, ${weights.length} weigh-ins`}>
      {width > 0 ? (
        <Svg width={width} height={CHART_HEIGHT}>
          {weights.length > 2 ? (
            <SvgLine x1={x(first)} y1={y(trend.at(first))} x2={x(last)} y2={y(trend.at(last))} stroke={c.primary} strokeWidth={3} strokeLinecap="round" />
          ) : null}
          {weights.map((w) => (
            <Circle key={w.date} cx={x(w.date)} cy={y(w.kg)} r={DOT} fill={c.faint} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}
