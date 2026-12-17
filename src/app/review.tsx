import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { MealEditor, type Draft } from '@/components/meal-editor';
import { Button, Field, Screen, T } from '@/components/ui';
import { dayKey, slotForTime } from '@/core/dates';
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

  const [status, setStatus] = useState<Status>({ kind: 'loading', started: Date.now() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [model, setModel] = useState<string | undefined>();
  const [hint, setHint] = useState('');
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
      <Screen edges={['left', 'right', 'bottom']}>
        <View style={styles.center}>
          <T muted>This estimate is no longer available.</T>
          <Button title="Add a meal" onPress={() => router.replace('/add')} style={{ marginTop: space.lg }} />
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

  if (status.kind !== 'ready' || !draft) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        {photoUri ? <Image source={{ uri: photoUri }} style={styles.photo} accessibilityIgnoresInvertColors /> : null}
        {input.kind === 'text' ? (
          <T v="title" style={{ marginTop: space.lg }}>
            “{input.text}”
          </T>
        ) : null}
        <View style={styles.center}>
          {status.kind === 'loading' ? (
            <>
              <ActivityIndicator color={c.text} />
              <T muted style={{ marginTop: space.md }} accessibilityLiveRegion="polite">
                {elapsed < 4 ? 'Looking at the meal' : elapsed < 12 ? 'Estimating portions and nutrition' : 'Checking the numbers'}
              </T>
            </>
          ) : status.kind === 'empty' ? (
            <>
              <T>No food found{input.kind === 'photo' ? ' in this photo' : ''}.</T>
              <Button title="Try another" onPress={() => router.replace('/add')} style={{ marginTop: space.lg }} />
            </>
          ) : status.kind === 'error' ? (
            <>
              <T style={{ textAlign: 'center' }}>{status.message}</T>
              <Button title="Try again" onPress={() => run(hint.trim() || undefined)} style={{ marginTop: space.lg }} />
            </>
          ) : null}
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      edges={['left', 'right', 'bottom']}
      footer={<Button title="Save to log" onPress={save} disabled={draft.items.length === 0} />}>
      <MealEditor draft={draft} onChange={setDraft} photoUri={photoUri} sample={sample} />

      {input.kind === 'photo' ? (
        <View style={{ marginTop: space.xl, gap: space.sm }}>
          <Field
            label="Something the photo can't show?"
            placeholder="Cooked in butter, it's a large bowl..."
            value={hint}
            onChangeText={setHint}
            maxLength={MAX_HINT}
          />
          <Button title="Estimate again" kind="secondary" onPress={() => run(hint.trim() || undefined)} disabled={!hint.trim()} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14, marginTop: space.md },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxl },
});
