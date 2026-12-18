import { useState } from 'react';
import { View } from 'react-native';

import {
  ACTIVITY_LABELS,
  cmToFeetInches,
  feetInchesToCm,
  kgToLb,
  lbToKg,
} from '@/core/targets';
import type { ActivityLevel, Goal, Profile, Sex, Units } from '@/core/types';
import { space, useColors } from '@/lib/theme';

import { Field, Line, Row, Segmented, T } from './ui';

const ACTIVITY_OPTIONS = Object.keys(ACTIVITY_LABELS) as ActivityLevel[];

const num = (t: string) => {
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const digits = (t: string) => t.replace(/[^0-9.]/g, '').slice(0, 5);

/** Edits a profile. Text fields keep their own text so a half-typed number isn't rewritten. */
export function ProfileForm({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const c = useColors();
  const imperial = value.units === 'imperial';
  const ft = cmToFeetInches(value.heightCm);
  const [age, setAge] = useState(String(value.age));
  const [weight, setWeight] = useState(String(Math.round(imperial ? kgToLb(value.weightKg) : value.weightKg)));
  const [cm, setCm] = useState(String(Math.round(value.heightCm)));
  const [feet, setFeet] = useState(String(ft.feet));
  const [inches, setInches] = useState(String(ft.inches));

  const setUnits = (units: Units) => {
    const f = cmToFeetInches(value.heightCm);
    setWeight(String(Math.round(units === 'imperial' ? kgToLb(value.weightKg) : value.weightKg)));
    setCm(String(Math.round(value.heightCm)));
    setFeet(String(f.feet));
    setInches(String(f.inches));
    onChange({ ...value, units });
  };

  const setWeightText = (t: string) => {
    setWeight(digits(t));
    const n = num(t);
    if (n > 0) onChange({ ...value, weightKg: imperial ? lbToKg(n) : n });
  };

  const setHeight = (nextFeet: string, nextInches: string, nextCm: string) => {
    setFeet(nextFeet);
    setInches(nextInches);
    setCm(nextCm);
    const heightCm = imperial ? feetInchesToCm(num(nextFeet), num(nextInches)) : num(nextCm);
    if (heightCm > 50) onChange({ ...value, heightCm });
  };

  return (
    <View style={{ gap: space.lg }}>
      <Segmented
        label="Units"
        options={[
          { value: 'imperial', label: 'lb and ft' },
          { value: 'metric', label: 'kg and cm' },
        ]}
        value={value.units}
        onChange={setUnits}
      />
      <Segmented<Sex>
        label="Sex (used in the resting calorie formula)"
        options={[
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
        ]}
        value={value.sex}
        onChange={(sex) => onChange({ ...value, sex })}
      />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Age"
            value={age}
            keyboardType="number-pad"
            onChangeText={(t) => {
              setAge(digits(t));
              const n = Math.round(num(t));
              if (n >= 13 && n <= 110) onChange({ ...value, age: n });
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={imperial ? 'Weight (lb)' : 'Weight (kg)'} value={weight} keyboardType="decimal-pad" onChangeText={setWeightText} />
        </View>
      </View>
      {imperial ? (
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field label="Height (ft)" value={feet} keyboardType="number-pad" onChangeText={(t) => setHeight(digits(t), inches, cm)} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="(in)" value={inches} keyboardType="number-pad" onChangeText={(t) => setHeight(feet, digits(t), cm)} />
          </View>
        </View>
      ) : (
        <Field label="Height (cm)" value={cm} keyboardType="number-pad" onChangeText={(t) => setHeight(feet, inches, digits(t))} />
      )}
      <Segmented<Goal>
        label="Goal"
        options={[
          { value: 'lose', label: 'Lose' },
          { value: 'maintain', label: 'Maintain' },
          { value: 'gain', label: 'Gain' },
        ]}
        value={value.goal}
        onChange={(goal) => onChange({ ...value, goal })}
      />
      <View>
        <T v="small" muted>
          Activity
        </T>
        {ACTIVITY_OPTIONS.map((a, i) => (
          <View key={a}>
            {i > 0 ? <Line /> : null}
            <Row onPress={() => onChange({ ...value, activity: a })} accessibilityLabel={ACTIVITY_LABELS[a]}>
              <View
                accessibilityRole="radio"
                accessibilityState={{ selected: value.activity === a }}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  borderWidth: value.activity === a ? 6 : 1.5,
                  borderColor: value.activity === a ? c.primary : c.faint,
                }}
              />
              <T style={{ flex: 1 }}>{ACTIVITY_LABELS[a]}</T>
            </Row>
          </View>
        ))}
      </View>
    </View>
  );
}
