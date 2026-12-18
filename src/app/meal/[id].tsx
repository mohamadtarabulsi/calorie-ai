import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';

import { MealEditor, type Draft } from '@/components/meal-editor';
import { Button, Card, Screen, T } from '@/components/ui';
import { dayLabel } from '@/core/dates';
import { timeLabel } from '@/lib/format';
import { useStore } from '@/lib/store';
import { space } from '@/lib/theme';

export default function MealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, dispatch } = useStore();
  const meal = state.meals.find((m) => m.id === id);
  const [draft, setDraft] = useState<Draft | null>(meal ? { title: meal.title, slot: meal.slot, items: meal.items, notes: meal.notes } : null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!meal || !draft) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <T muted style={{ marginTop: space.xl }}>
          This meal was deleted.
        </T>
      </Screen>
    );
  }

  const changed =
    draft.title !== meal.title || draft.slot !== meal.slot || JSON.stringify(draft.items) !== JSON.stringify(meal.items);

  const save = () => {
    dispatch({ type: 'saveMeal', meal: { ...meal, title: draft.title.trim() || 'Meal', slot: draft.slot, items: draft.items } });
    router.back();
  };

  const remove = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    dispatch({ type: 'deleteMeal', id: meal.id });
    router.back();
  };

  return (
    <Screen
      edges={['left', 'right', 'bottom']}
      footer={<Button title={changed ? 'Save changes' : 'Done'} onPress={changed ? save : () => router.back()} disabled={draft.items.length === 0} />}>
      <Card style={{ marginTop: space.sm, padding: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md }}>
          {meal.thumbnail ? (
            <Image source={{ uri: meal.thumbnail }} style={{ width: 64, height: 64, borderRadius: 16 }} accessibilityIgnoresInvertColors />
          ) : null}
          <T v="small" muted>
            Logged {dayLabel(meal.date) === 'Today' ? 'today' : `on ${dayLabel(meal.date)}`} at {timeLabel(meal.loggedAt)}
          </T>
        </View>
        <MealEditor draft={draft} onChange={setDraft} />
      </Card>
      <View style={{ marginTop: space.xl }}>
        <Button title={confirmDelete ? 'Tap again to delete' : 'Delete meal'} kind="danger" onPress={remove} />
      </View>
    </Screen>
  );
}
