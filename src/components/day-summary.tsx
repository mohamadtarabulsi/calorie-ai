import { StyleSheet, View } from 'react-native';

import type { Nutrients } from '@/core/types';
import { grams, kcal } from '@/lib/format';
import { space } from '@/lib/theme';

import { Bar, T } from './ui';

export function DaySummary({ eaten, burned, target }: { eaten: Nutrients; burned: number; target: Nutrients }) {
  const allowance = target.kcal + burned;
  const left = allowance - eaten.kcal;
  const over = left < 0;

  return (
    <View style={{ gap: space.lg }}>
      <View>
        <T v="display" accessibilityRole="text">
          {kcal(Math.abs(left))}
        </T>
        <T muted>{over ? 'calories over' : 'calories left'}</T>
      </View>

      <Bar value={eaten.kcal} max={allowance} height={10} />

      <View style={styles.equation}>
        <Stat label="Goal" value={kcal(target.kcal)} />
        <Stat label="Food" value={kcal(eaten.kcal)} />
        <Stat label="Exercise" value={kcal(burned)} />
      </View>

      <View style={{ gap: space.md }}>
        <Macro label="Protein" value={eaten.protein} target={target.protein} />
        <Macro label="Carbs" value={eaten.carbs} target={target.carbs} />
        <Macro label="Fat" value={eaten.fat} target={target.fat} />
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T v="small" muted>
        {label}
      </T>
      <T v="heading" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
    </View>
  );
}

function Macro({ label, value, target }: { label: string; value: number; target: number }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.macroHead}>
        <T v="small">{label}</T>
        <T v="small" muted style={{ fontVariant: ['tabular-nums'] }}>
          {grams(value)} of {grams(target)} g
        </T>
      </View>
      <Bar value={value} max={target} height={6} />
    </View>
  );
}

const styles = StyleSheet.create({
  equation: { flexDirection: 'row', gap: space.md },
  macroHead: { flexDirection: 'row', justifyContent: 'space-between' },
});
