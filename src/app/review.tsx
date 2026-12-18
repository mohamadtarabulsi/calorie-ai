import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MealEditor, type Draft } from '@/components/meal-editor';
import { Button, Field, IconButton, Screen, T } from '@/components/ui';
import { dayKey, slotForTime, SLOT_LABELS } from '@/core/dates';
import { composeHint, parsePlateGrams, PLATE_GRAMS } from '@/core/hints';
import type { Meal } from '@/core/types';
import { analyze, ApiError, type AnalyzeBody } from '@/lib/api';
import { newId } from '@/lib/ids';
import { MAX_HINT } from '@/lib/limits';
import { getPending, type PendingInput } from '@/lib/pending';
import { findSample } from '@/lib/samples';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

type Status = { kind: 'loading'; started: number } | { kind: 'error'; message: string } | { kind: 'empty' } | { kind: 'ready' };

async function body(input: PendingInput, hint?: string): Promise<AnalyzeBody> {
  if (input.kind === 'text') return { kind: 'text', text: input.text };
  const photo = await input.prepared;
  return { kind: 'photo', image: photo.base64, mediaType: 'image/jpeg', ...(hint ? { hint } : {}) };
}

export default function ReviewScreen() {
  const params = useLocalSearchParams<{ pending?: string; date?: string }>();
  const input = params.pending ? getPending(params.pending) : undefined;
  const { dispatch } = useStore();
  const c = useColors();
  const insets = useSafeAreaInsets();

  const [status, setStatus] = useState<Status>({ kind: 'loading', started: Date.now() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [model, setModel] = useState<string | undefined>();
  const [hint, setHint] = useState('');
  const [plate, setPlate] = useState('');
  const [thumbnail, setThumbnail] = useState<string | undefined>();
  const [elapsed, setElapsed] = useState(0);
  const abort = useRef<AbortController | null>(null);

  const run = useCallback(
    async (withHint?: string) => {
      if (!input) return;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setStatus({ kind: 'loading', started: Date.now() });
      let request: AnalyzeBody;
      try {
        request = await body(input, withHint);
        if (input.kind === 'photo') setThumbnail((await input.prepared).thumbnail);
      } catch {
        if (!controller.signal.aborted) setStatus({ kind: 'error', message: 'Could not read the photo. Try another one.' });
        return;
      }
      try {
        const r = await analyze(request, controller.signal);
        if (controller.signal.aborted) return;
        setModel(r.model);
        if (!r.isFood) {
          setStatus({ kind: 'empty' });
          return;
        }
        setDraft((prev) => ({
          title: r.title,
          slot: prev?.slot ?? slotForTime(new Date()),
          items: r.items,
          notes: r.notes,
          warnings: r.warnings,
        }));
        setStatus({ kind: 'ready' });
      } catch (e) {
        if (controller.signal.aborted) return;
        setStatus({ kind: 'error', message: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
      }
    },
    [input],
  );

  useEffect(() => {
    run();
    return () => abort.current?.abort();
  }, [run]);

  useEffect(() => {
    if (status.kind !== 'loading') return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - status.started) / 1000)), 500);
    return () => clearInterval(t);
  }, [status]);

  if (!input) {
    return (
      <Screen edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.center}>
          <T muted>This estimate is no longer available.</T>
          <Button title="Add a meal" onPress={() => router.replace('/add')} style={{ marginTop: space.lg, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  const sample = input.kind === 'photo' ? findSample(input.sampleId) : undefined;
  const photoUri = input.kind === 'photo' ? input.previewUri : undefined;

  const save = () => {
    if (!draft) return;
    const now = new Date();
    const meal: Meal = {
      id: newId(),
      date: params.date ?? dayKey(now),
      loggedAt: now.toISOString(),
      slot: draft.slot,
      title: draft.title.trim() || 'Meal',
      items: draft.items,
      source: sample ? 'sample' : input.kind,
      thumbnail,
      notes: draft.notes,
      model,
    };
    dispatch({ type: 'saveMeal', meal });
    router.dismissTo({ pathname: '/', params: params.date && params.date !== dayKey(now) ? { date: params.date } : {} });
  };

  const sentHint = composeHint(parsePlateGrams(plate), hint);
  const ready = status.kind === 'ready' && draft;

  return (
    <Screen
      edges={['left', 'right', 'bottom']}
      padded={false}
      footer={
        ready ? (
          <Button title={`Add to ${SLOT_LABELS[draft.slot].toLowerCase()}`} onPress={save} disabled={draft.items.length === 0} />
        ) : undefined
      }>
      {photoUri ? (
        <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ height: insets.top + 64 }} />
      )}
      <IconButton icon="close" label="Close" onPress={() => router.back()} style={[styles.close, { top: insets.top + 10 }]} />

      <View style={[styles.sheet, { backgroundColor: c.card }, photoUri ? styles.overlap : null]}>
        {ready ? (
          <>
            <MealEditor draft={draft} onChange={setDraft} sample={sample} />
            {input.kind === 'photo' ? (
              <View style={{ marginTop: space.xl, gap: space.sm }}>
                <Field
                  label="Weighed it? Grams of food, without the plate"
                  placeholder="350"
                  value={plate}
                  onChangeText={(t) => setPlate(t.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  maxLength={String(PLATE_GRAMS.max).length}
                />
                <T v="small" muted>
                  In testing, weighing cut the average error from 32% to 26%.
                </T>
                <Field
                  label="Something the photo can't show?"
                  placeholder="Cooked in butter, it's a large bowl..."
                  value={hint}
                  onChangeText={setHint}
                  maxLength={MAX_HINT}
                />
                <Button title="Estimate again" kind="secondary" onPress={() => run(sentHint)} disabled={!sentHint} />
              </View>
            ) : null}
          </>
        ) : (
          <View>
            {input.kind === 'text' ? <T v="title" style={{ fontSize: 24, lineHeight: 30 }}>“{input.text}”</T> : null}
            <View style={styles.center}>
              {status.kind === 'loading' ? (
                <>
                  <ActivityIndicator color={c.primary} size="large" />
                  <T v="label" style={{ marginTop: space.md }} accessibilityLiveRegion="polite">
                    {elapsed < 4 ? 'Looking at the meal' : elapsed < 12 ? 'Estimating portions and nutrition' : 'Checking the numbers'}
                  </T>
                  <T v="small" muted style={{ marginTop: 2 }}>
                    Usually a few seconds
                  </T>
                </>
              ) : status.kind === 'empty' ? (
                <>
                  <T v="label">No food found{input.kind === 'photo' ? ' in this photo' : ''}.</T>
                  <Button title="Try another" onPress={() => router.replace('/add')} style={styles.centerButton} />
                </>
              ) : status.kind === 'error' ? (
                <>
                  <T v="label" style={{ textAlign: 'center' }}>
                    {status.message}
                  </T>
                  <Button title="Try again" onPress={() => run(sentHint)} style={styles.centerButton} />
                </>
              ) : null}
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 300 },
  close: { position: 'absolute', left: space.lg },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 22, paddingBottom: space.lg, minHeight: 420 },
  overlap: { marginTop: -30 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxl },
  centerButton: { marginTop: space.lg, alignSelf: 'stretch' },
});
