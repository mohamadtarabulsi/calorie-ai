import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { SLOT_LABELS } from '@/core/dates';
import { itemNutrients, sumItems, totalGrams } from '@/core/nutrition';
import { likelyRange, type RangeKind } from '@/core/range';
import type { Confidence, FoodItem, MealSlot } from '@/core/types';
import { analyze, ApiError } from '@/lib/api';
import { grams, kcal } from '@/lib/format';
import { MAX_TEXT } from '@/lib/limits';
import type { Sample } from '@/lib/samples';
import { font, space, type, useColors } from '@/lib/theme';

import { Button, Dot, Field, Segmented, T } from './ui';

export type Draft = {
  title: string;
  slot: MealSlot;
  items: FoodItem[];
  notes?: string;
  warnings?: string[];
};

const SLOTS = (Object.keys(SLOT_LABELS) as MealSlot[]).map((value) => ({ value, label: SLOT_LABELS[value] }));

/** The body of the estimate and meal screens: name, totals, macro split, foods with portions. */
export function MealEditor({
  draft,
  onChange,
  sample,
  range,
  note,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  sample?: Sample;
  /** Set while the total is still the model's own photo estimate, to show how far off it can be. */
  range?: RangeKind;
  /** Shown under the totals, such as the second model's check. */
  note?: ReactNode;
}) {
  const c = useColors();
  const total = sumItems(draft.items);
  const likely = range ? likelyRange(total.kcal, range) : null;
  const setItems = (items: FoodItem[]) => onChange({ ...draft, items });

  return (
    <View>
      <TextInput
        value={draft.title}
        onChangeText={(title) => onChange({ ...draft, title })}
        style={[styles.title, { color: c.text }]}
        accessibilityLabel="Meal name"
        maxLength={80}
      />

      <View style={styles.total} accessible accessibilityLabel={`${kcal(total.kcal)} calories`}>
        <T v="display">{kcal(total.kcal)}</T>
        <T v="label" muted>
          kcal
        </T>
      </View>
      {likely ? (
        <View style={styles.likely}>
          <T v="label">
            Likely {kcal(likely.low)} to {kcal(likely.high)}
          </T>
          <T v="small" muted>
            On 507 lab-weighed dishes, a range like this held the real number about 8 times in 10.
          </T>
        </View>
      ) : null}

      <MacroSplit protein={total.protein} carbs={total.carbs} fat={total.fat} />

      {sample ? <SampleTruth sample={sample} estimate={total.kcal} estimateGrams={totalGrams(draft.items)} /> : null}

      {note}

      <View style={{ marginTop: space.lg }}>
        <Segmented options={SLOTS} value={draft.slot} onChange={(slot) => onChange({ ...draft, slot })} />
      </View>

      <View style={{ marginTop: space.md }}>
        {draft.items.length === 0 ? (
          <T muted style={{ paddingVertical: space.md }}>
            No foods left. Add one below.
          </T>
        ) : null}
        {draft.items.map((item, i) => (
          <ItemRow
            key={item.id}
            item={item}
            last={i === draft.items.length - 1}
            onGrams={(g) => setItems(draft.items.map((x) => (x.id === item.id ? { ...x, grams: g } : x)))}
            onRemove={() => setItems(draft.items.filter((x) => x.id !== item.id))}
          />
        ))}
      </View>

      <AddMissing onAdd={(items) => setItems([...draft.items, ...items])} />

      {draft.notes ? (
        <T v="small" muted style={{ marginTop: space.lg }}>
          {draft.notes}
        </T>
      ) : null}
      {draft.warnings && draft.warnings.length > 0 ? (
        <T v="small" muted style={{ marginTop: space.sm }}>
          Checked the numbers and fixed {draft.warnings.length === 1 ? 'one value' : `${draft.warnings.length} values`} that did not
          add up.
        </T>
      ) : null}
    </View>
  );
}

/** One bar split by where the calories come from, with grams underneath. */
function MacroSplit({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }) {
  const c = useColors();
  const parts = [
    { key: 'protein', label: 'Protein', g: protein, kcal: protein * 4, color: c.protein },
    { key: 'carbs', label: 'Carbs', g: carbs, kcal: carbs * 4, color: c.carbs },
    { key: 'fat', label: 'Fat', g: fat, kcal: fat * 9, color: c.fat },
  ];
  const sum = parts.reduce((s, p) => s + p.kcal, 0);
  return (
    <View>
      <View style={[styles.split, sum === 0 && { backgroundColor: c.track }]}>
        {sum > 0
          ? parts
              .filter((p) => p.kcal > 0)
              .map((p) => <View key={p.key} style={{ flex: p.kcal / sum, backgroundColor: p.color, borderRadius: 3 }} />)
          : null}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => (
          <View key={p.key} style={styles.legendItem}>
            <Dot color={p.color} />
            <T v="small" style={{ color: c.muted }}>
              {p.label} <T v="small">{grams(p.g)} g</T>
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

function SampleTruth({ sample, estimate, estimateGrams }: { sample: Sample; estimate: number; estimateGrams: number }) {
  const c = useColors();
  const diff = estimate - sample.truth.kcal;
  const pct = Math.round((Math.abs(diff) / sample.truth.kcal) * 100);
  return (
    <View style={[styles.truth, { backgroundColor: c.primarySoft }]}>
      <T v="small" style={{ color: c.primaryText, fontSize: 14, lineHeight: 19 }}>
        This dish was weighed in a lab for the Nutrition5k study: {kcal(sample.truth.kcal)} kcal in {kcal(sample.truth.grams)} g.
        The estimate is {pct === 0 ? 'right on' : `${pct}% ${diff > 0 ? 'over' : 'under'}`}, with {kcal(estimateGrams)} g of food.
      </T>
    </View>
  );
}

const CONFIDENCE: Record<Confidence, string> = { high: 'Sure', medium: 'Fairly sure', low: 'Unsure, check it' };

function ItemRow({
  item,
  last,
  onGrams,
  onRemove,
}: {
  item: FoodItem;
  last: boolean;
  onGrams: (g: number) => void;
  onRemove: () => void;
}) {
  const c = useColors();
  const [text, setText] = useState(String(item.grams));
  useEffect(() => setText(String(item.grams)), [item.grams]);
  const n = itemNutrients(item);
  const step = Math.max(5, Math.round((item.grams * 0.1) / 5) * 5);
  const dot = item.confidence === 'high' ? c.primary : item.confidence === 'medium' ? c.carbs : c.faint;

  const commit = (value: number) => {
    const g = Math.max(1, Math.min(5000, Math.round(value)));
    setText(String(g));
    // Leaving the field without a change isn't an edit.
    if (g !== item.grams) onGrams(g);
  };

  return (
    <View style={[styles.item, !last && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={styles.itemTop}>
        <T v="label" style={{ flex: 1 }}>
          {item.name}
        </T>
        <T v="number" style={styles.itemKcal}>
          {kcal(n.kcal)}
          <T v="small" muted>
            {' kcal'}
          </T>
        </T>
      </View>
      <View style={styles.itemBottom}>
        <View style={styles.meta}>
          <Dot color={dot} size={7} />
          <T v="small" muted numberOfLines={1}>
            {CONFIDENCE[item.confidence]}
          </T>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} onPress={onRemove} hitSlop={8}>
            <T v="small" style={{ color: c.faint, marginLeft: space.sm }}>
              Remove
            </T>
          </Pressable>
        </View>
        <View style={[styles.stepper, { backgroundColor: c.surface }]}>
          <StepButton icon="remove" label={`Less ${item.name}`} onPress={() => commit(item.grams - step)} />
          <TextInput
            value={text}
            onChangeText={(t) => setText(t.replace(/[^0-9]/g, ''))}
            onEndEditing={() => commit(Number(text) || item.grams)}
            onBlur={() => commit(Number(text) || item.grams)}
            keyboardType="number-pad"
            accessibilityLabel={`${item.name} grams`}
            style={[styles.gramsInput, { color: c.text }]}
          />
          <T v="small" style={{ fontFamily: font.extra, marginRight: 2 }}>
            g
          </T>
          <StepButton icon="add" label={`More ${item.name}`} onPress={() => commit(item.grams + step)} />
        </View>
      </View>
    </View>
  );
}

function StepButton({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.step, { opacity: pressed ? 0.5 : 1 }]}>
      <Ionicons name={icon} size={17} color={c.text} />
    </Pressable>
  );
}

function AddMissing({ onAdd }: { onAdd: (items: FoodItem[]) => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const t = text.trim();
    if (t.length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const result = await analyze({ kind: 'text', text: t });
      if (!result.isFood || result.items.length === 0) setError('That did not sound like food. Try naming it differently.');
      else {
        onAdd(result.items);
        setText('');
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add that.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: space.lg, gap: space.sm }}>
      <View style={styles.addRow}>
        <View style={{ flex: 1 }}>
          <Field
            label="Missed something?"
            placeholder="A can of Coke, a spoon of ranch..."
            value={text}
            onChangeText={setText}
            maxLength={MAX_TEXT}
            onSubmitEditing={submit}
            returnKeyType="done"
          />
        </View>
        <Button title="Add" kind="secondary" onPress={submit} loading={busy} disabled={text.trim().length < 2} style={styles.addButton} />
      </View>
      {error ? <T v="small" style={{ color: c.over }}>{error}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, fontSize: 24, lineHeight: 30, letterSpacing: -0.3, paddingVertical: 2 },
  total: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: space.sm },
  likely: { gap: 1, marginTop: 2 },
  split: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 3, marginTop: space.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  truth: { marginTop: space.lg, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14 },
  item: { paddingVertical: 12, gap: 8 },
  itemTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  itemBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, height: 36 },
  step: { width: 30, height: 36, alignItems: 'center', justifyContent: 'center' },
  gramsInput: { ...type.label, width: 40, textAlign: 'right', paddingVertical: 0, paddingRight: 2 },
  itemKcal: { textAlign: 'right', fontSize: 16 },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  addButton: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18 },
});
