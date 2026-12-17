import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { SLOT_LABELS } from '@/core/dates';
import { itemNutrients, sumItems, totalGrams } from '@/core/nutrition';
import type { FoodItem, MealSlot } from '@/core/types';
import { analyze, ApiError } from '@/lib/api';
import { grams, kcal } from '@/lib/format';
import { MAX_TEXT } from '@/lib/limits';
import type { Sample } from '@/lib/samples';
import { space, type, useColors } from '@/lib/theme';

import { Button, Field, Line, Section, Segmented, T } from './ui';

export type Draft = {
  title: string;
  slot: MealSlot;
  items: FoodItem[];
  notes?: string;
  warnings?: string[];
};

const SLOTS = (Object.keys(SLOT_LABELS) as MealSlot[]).map((value) => ({ value, label: SLOT_LABELS[value] }));

export function MealEditor({
  draft,
  onChange,
  photoUri,
  sample,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  photoUri?: string;
  sample?: Sample;
}) {
  const c = useColors();
  const total = sumItems(draft.items);
  const setItems = (items: FoodItem[]) => onChange({ ...draft, items });

  return (
    <View>
      {photoUri ? <Image source={{ uri: photoUri }} style={styles.photo} accessibilityIgnoresInvertColors /> : null}

      <TextInput
        value={draft.title}
        onChangeText={(title) => onChange({ ...draft, title })}
        style={[type.title, styles.title, { color: c.text }]}
        accessibilityLabel="Meal name"
        maxLength={80}
      />

      <View style={styles.totals}>
        <View style={{ flex: 1.4 }}>
          <T v="display" style={{ fontSize: 36 }}>
            {kcal(total.kcal)}
          </T>
          <T v="small" muted>
            calories
          </T>
        </View>
        <Macro label="Protein" value={total.protein} />
        <Macro label="Carbs" value={total.carbs} />
        <Macro label="Fat" value={total.fat} />
      </View>

      {sample ? <SampleTruth sample={sample} estimate={total.kcal} estimateGrams={totalGrams(draft.items)} /> : null}

      <View style={{ marginTop: space.lg }}>
        <Segmented options={SLOTS} value={draft.slot} onChange={(slot) => onChange({ ...draft, slot })} />
      </View>

      <Section title="What's on the plate">
        {draft.items.length === 0 ? <T muted>No items. Add one below.</T> : null}
        {draft.items.map((item, i) => (
          <View key={item.id}>
            {i > 0 ? <Line /> : null}
            <ItemRow
              item={item}
              onGrams={(g) => setItems(draft.items.map((x) => (x.id === item.id ? { ...x, grams: g } : x)))}
              onRemove={() => setItems(draft.items.filter((x) => x.id !== item.id))}
            />
          </View>
        ))}
        <AddMissing onAdd={(items) => setItems([...draft.items, ...items])} />
      </Section>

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

function Macro({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flex: 1 }}>
      <T v="heading" style={{ fontVariant: ['tabular-nums'] }}>
        {grams(value)} g
      </T>
      <T v="small" muted>
        {label}
      </T>
    </View>
  );
}

function SampleTruth({ sample, estimate, estimateGrams }: { sample: Sample; estimate: number; estimateGrams: number }) {
  const c = useColors();
  const diff = estimate - sample.truth.kcal;
  const pct = Math.round((Math.abs(diff) / sample.truth.kcal) * 100);
  return (
    <View style={[styles.truth, { backgroundColor: c.surface }]}>
      <T v="small">
        Weighed in the Nutrition5k study: {kcal(sample.truth.kcal)} calories in {kcal(sample.truth.grams)} g of food.
      </T>
      <T v="small" muted>
        This estimate is {pct === 0 ? 'right on' : `${pct}% ${diff > 0 ? 'high' : 'low'}`}, with {kcal(estimateGrams)} g estimated.
      </T>
    </View>
  );
}

function ItemRow({ item, onGrams, onRemove }: { item: FoodItem; onGrams: (g: number) => void; onRemove: () => void }) {
  const c = useColors();
  const [text, setText] = useState(String(item.grams));
  const n = itemNutrients(item);
  const step = Math.max(5, Math.round(item.grams * 0.1 / 5) * 5);

  const commit = (value: number) => {
    const g = Math.max(1, Math.min(5000, Math.round(value)));
    setText(String(g));
    onGrams(g);
  };

  return (
    <View style={styles.item}>
      <View style={styles.itemHead}>
        <View style={{ flex: 1 }}>
          <T>{item.name}</T>
          <T v="small" muted>
            {kcal(n.kcal)} cal, {grams(n.protein)} g protein{item.confidence === 'low' ? ', unsure, check the amount' : ''}
          </T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} onPress={onRemove} hitSlop={10}>
          <Ionicons name="close" size={20} color={c.muted} />
        </Pressable>
      </View>
      <View style={styles.stepper}>
        <StepButton icon="remove" label={`Less ${item.name}`} onPress={() => commit(item.grams - step)} />
        <TextInput
          value={text}
          onChangeText={(t) => setText(t.replace(/[^0-9]/g, ''))}
          onEndEditing={() => commit(Number(text) || item.grams)}
          onBlur={() => commit(Number(text) || item.grams)}
          keyboardType="number-pad"
          accessibilityLabel={`${item.name} grams`}
          style={[type.body, styles.gramsInput, { color: c.text, borderColor: c.line }]}
        />
        <T v="small" muted>
          g
        </T>
        <StepButton icon="add" label={`More ${item.name}`} onPress={() => commit(item.grams + step)} />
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
      style={({ pressed }) => [styles.step, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={18} color={c.text} />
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
      <Field
        label="Missed something?"
        placeholder="A can of Coke, a tablespoon of ranch..."
        value={text}
        onChangeText={setText}
        maxLength={MAX_TEXT}
        onSubmitEditing={submit}
        returnKeyType="done"
      />
      <Button title="Add it" kind="secondary" onPress={submit} loading={busy} disabled={text.trim().length < 2} />
      {error ? <T style={{ color: c.over }}>{error}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14, marginTop: space.md },
  title: { marginTop: space.lg, paddingVertical: 4 },
  totals: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginTop: space.md },
  truth: { marginTop: space.lg, padding: space.md, borderRadius: 10, gap: 2 },
  item: { paddingVertical: space.md, gap: space.sm },
  itemHead: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  step: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  gramsInput: { width: 72, textAlign: 'center', borderWidth: 1, borderRadius: 8, paddingVertical: 6 },
});
