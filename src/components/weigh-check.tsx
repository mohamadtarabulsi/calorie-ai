import { useState } from 'react';
import { View } from 'react-native';

import { parsePlateGrams, PLATE_GRAMS } from '@/core/hints';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

import { Button, Field, T } from './ui';

const digits = (t: string) => t.replace(/\D/g, '');

/** One optional check on a photo estimate: put the plate on a scale and type what it shows. */
export function WeighCheck({ grams, onWeight, onUndo }: { grams?: number; onWeight: (grams: number) => void; onUndo: () => void }) {
  const { state, dispatch } = useStore();
  const c = useColors();
  const profile = state.profile;
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState('');
  const [plate, setPlate] = useState(profile?.emptyPlateG ? String(profile.emptyPlateG) : '');
  const food = parsePlateGrams(String(Number(scale) - Number(plate)));

  if (grams !== undefined) {
    return (
      <View style={{ marginTop: space.md, padding: space.md, borderRadius: 14, backgroundColor: c.primarySoft, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T v="small" style={{ flex: 1 }}>
          Weighed: {grams} g of food. On two sets of phone photos, weighing cut the average miss from 29% to 14% and from 18% to 16%.
        </T>
        <Button title="Undo" kind="plain" accessibilityLabel="Go back to the photo's portions" onPress={onUndo} />
      </View>
    );
  }
  if (!open) return <Button title="Got a scale? Weigh the plate" kind="secondary" onPress={() => setOpen(true)} style={{ marginTop: space.md }} />;

  const use = () => {
    if (food === undefined) return;
    const emptyPlateG = Number(plate) || undefined;
    if (profile && emptyPlateG !== profile.emptyPlateG) dispatch({ type: 'setProfile', profile: { ...profile, emptyPlateG } });
    setOpen(false);
    onWeight(food);
  };
  return (
    <View style={{ marginTop: space.md, padding: space.md, borderRadius: 14, backgroundColor: c.bg, gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Field
            label="The scale shows (g)"
            placeholder="780"
            value={scale}
            onChangeText={(t) => setScale(digits(t))}
            keyboardType="number-pad"
            maxLength={String(PLATE_GRAMS.max).length}
            autoFocus
            onSubmitEditing={use}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Empty plate (g)" placeholder="0" value={plate} onChangeText={(t) => setPlate(digits(t))} keyboardType="number-pad" maxLength={4} onSubmitEditing={use} />
        </View>
      </View>
      <T v="small" muted>
        Leave the second box blank if you zeroed the scale with the plate on it. The app remembers your plate for next time.
      </T>
      <Button title={food === undefined ? 'Use this weight' : `Use ${food} g of food`} onPress={use} disabled={food === undefined} />
      <Button title="Skip" kind="plain" onPress={() => setOpen(false)} />
    </View>
  );
}
