import { StyleSheet, View } from 'react-native';

import type { Nutrients } from '@/core/types';
import { grams, kcal } from '@/lib/format';
import { macroColors, space, useColors, type Macro } from '@/lib/theme';

import { Ring } from './ring';
import { Bar, Card, Dot, T } from './ui';

export function DaySummary({ eaten, burned, target }: { eaten: Nutrients; burned: number; target: Nutrients }) {
  const c = useColors();
  const allowance = target.kcal + burned;
  const left = allowance - eaten.kcal;
  const over = left < 0;

  return (
    <View style={{ gap: 10 }}>
      <Card style={styles.hero}>
        <View
          accessible
          accessibilityLabel={`${kcal(Math.abs(left))} calories ${over ? 'over' : 'left'}`}
          accessibilityRole="text">
          <Ring
            size={148}
            stroke={15}
            progress={allowance > 0 ? eaten.kcal / allowance : 0}
            color={over ? c.over : c.primary}
            track={over ? c.overSoft : c.primarySoft}>
            <T v="number" style={styles.left}>
              {kcal(Math.abs(left))}
            </T>
            <T v="small" muted>
              {over ? 'calories over' : 'calories left'}
            </T>
          </Ring>
        </View>
        <View style={styles.equation}>
          <Stat label="Goal" value={kcal(target.kcal)} />
          <Stat label="Food" value={kcal(eaten.kcal)} />
          <Stat label="Exercise" value={burned ? `+${kcal(burned)}` : '0'} color={burned ? c.primary : undefined} />
        </View>
      </Card>

      <View style={styles.macros}>
        <MacroCard macro="protein" label="Protein" value={eaten.protein} target={target.protein} />
        <MacroCard macro="carbs" label="Carbs" value={eaten.carbs} target={target.carbs} />
        <MacroCard macro="fat" label="Fat" value={eaten.fat} target={target.fat} />
      </View>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  const c = useColors();
  return (
    <View style={styles.stat}>
      <T v="small" muted style={{ fontSize: 14 }}>
        {label}
      </T>
      <T v="number" style={{ fontSize: 18, color: color ?? c.text }}>
        {value}
      </T>
    </View>
  );
}

function MacroCard({ macro, label, value, target }: { macro: Macro; label: string; value: number; target: number }) {
  const c = useColors();
  const m = macroColors(c, macro);
  return (
    <Card style={styles.macro}>
      <View accessible accessibilityLabel={`${label}: ${grams(value)} of ${grams(target)} grams`}>
        <View style={styles.macroName}>
          <Dot color={m.color} />
          <T v="small" style={{ fontSize: 13 }}>
            {label}
          </T>
        </View>
        <View style={styles.amount}>
          <T v="number" style={{ fontSize: 22, letterSpacing: -0.4 }}>
            {grams(value)}
          </T>
          <T v="small" style={{ color: c.faint, fontSize: 13 }}>
            {' '}
            / {grams(target)} g
          </T>
        </View>
        <View style={{ marginTop: 8 }}>
          <Bar value={value} max={target} height={7} color={m.color} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 18 },
  left: { fontSize: 34, lineHeight: 38, letterSpacing: -1 },
  equation: { flex: 1, gap: 16 },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  macros: { flexDirection: 'row', gap: 10 },
  macro: { flex: 1, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 14 },
  macroName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amount: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
});
