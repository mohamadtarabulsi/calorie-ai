import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MealEditor, type Draft } from '@/components/meal-editor';
import { Button, Field, IconButton, Screen, T } from '@/components/ui';
import { WeighCheck } from '@/components/weigh-check';
import { dayKey, slotForTime, SLOT_LABELS } from '@/core/dates';
import { photoEstimate, weighedEstimate, type Camera } from '@/core/blend';
import { sumItems } from '@/core/nutrition';
import type { RangeKind } from '@/core/range';
import type { FoodItem, Meal } from '@/core/types';
import { analyze, ApiError, type AnalyzeBody } from '@/lib/api';
import { newId } from '@/lib/ids';
import { MAX_HINT } from '@/lib/limits';
import { getPending, type PendingInput } from '@/lib/pending';
import { findSample } from '@/lib/samples';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

type Status = { kind: 'loading'; started: number } | { kind: 'error'; message: string } | { kind: 'empty' } | { kind: 'ready' };

/**
 * The second model's check of a photo estimate. It starts once the first answer is on screen
 * and takes about 20 seconds. When it lands on an estimate nobody has edited, the blended
 * portions replace the first ones; after an edit it is offered instead of applied.
 */
type Check =
  | { kind: 'off' }
  | { kind: 'running' }
  | { kind: 'applied'; before: number; after: number; model: string }
  | { kind: 'offered'; items: FoodItem[]; after: number; model: string };

type AskInput = Exclude<PendingInput, { kind: 'known' }>;

async function body(input: AskInput, hint?: string): Promise<AnalyzeBody> {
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

  const known = input?.kind === 'known' ? input : undefined;
  const [status, setStatus] = useState<Status>(known ? { kind: 'ready' } : { kind: 'loading', started: Date.now() });
  const [draft, setDraft] = useState<Draft | null>(
    known ? { title: known.title, slot: known.slot ?? slotForTime(new Date()), items: known.items, notes: known.notes } : null,
  );
  const [model, setModel] = useState<string | undefined>();
  const [hint, setHint] = useState('');
  const [thumbnail, setThumbnail] = useState<string | undefined>(known?.thumbnail);
  const [elapsed, setElapsed] = useState(0);
  const [check, setCheck] = useState<Check>({ kind: 'off' });
  /** The model's own items and which measured range fits them. An edit replaces the items, so the range goes. */
  const [estimate, setEstimate] = useState<{ items: FoodItem[]; range: RangeKind } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const checkAbort = useRef<AbortController | null>(null);
  /** Both models' own answers, before any scaling. */
  const answers = useRef<{ first: FoodItem[]; second: FoodItem[] | null } | null>(null);
  /** The estimate last put on screen, to tell whether the person has edited it since. */
  const shown = useRef<FoodItem[] | null>(null);
  /** What the food weighed, and the edited portions it replaced, if they were edited. */
  const [weighed, setWeighed] = useState<{ grams: number; edited: FoodItem[] | null } | null>(null);
  const weighedRef = useRef(weighed);
  weighedRef.current = weighed;
  const draftRef = useRef<Draft | null>(null);
  draftRef.current = draft;

  // The samples come from a fixed camera above the plate, which needs no correction.
  const camera = input?.kind === 'photo' && input.sampleId ? 'rig' : 'phone';
  const photoRange: RangeKind = camera === 'rig' ? 'overhead' : 'phone';

  /** The models' answers as the person should see them, with the scale's weight when there is one. */
  const estimateFrom = useCallback(
    (a: { first: FoodItem[]; second: FoodItem[] | null }, grams?: number) => (grams ? weighedEstimate(a.first, a.second, grams) : photoEstimate(a.first, a.second, camera)),
    [camera],
  );

  const startCheck = useCallback(async (request: AnalyzeBody, first: FoodItem[]) => {
    checkAbort.current?.abort();
    const controller = new AbortController();
    checkAbort.current = controller;
    setCheck({ kind: 'running' });
    try {
      const second = await analyze({ ...request, check: true } as AnalyzeBody, controller.signal);
      if (controller.signal.aborted) return;
      if (!second.isFood || second.items.length === 0) {
        setCheck({ kind: 'off' });
        return;
      }
      answers.current = { first, second: second.items };
      const grams = weighedRef.current?.grams;
      const items = estimateFrom(answers.current, grams);
      // The totals without the scale's weight, for when the person takes it back.
      const before = Math.round(sumItems(estimateFrom({ first, second: null })).kcal);
      const after = Math.round(sumItems(estimateFrom(answers.current)).kcal);
      const current = draftRef.current?.items;
      if (current && current === shown.current) {
        shown.current = items;
        setDraft((prev) => (prev ? { ...prev, items } : prev));
        setEstimate({ items, range: grams ? 'weighed' : photoRange });
        setCheck({ kind: 'applied', before, after, model: second.model });
      } else {
        // Portions fixed by hand on top of a weight are better than anything the check could offer.
        setCheck(grams ? { kind: 'off' } : { kind: 'offered', items, after, model: second.model });
      }
    } catch {
      // The first estimate stands when the check fails or times out.
      if (!controller.signal.aborted) setCheck({ kind: 'off' });
    }
  }, [estimateFrom, photoRange]);

  const run = useCallback(
    async (withHint?: string) => {
      if (!input || input.kind === 'known') return;
      abort.current?.abort();
      checkAbort.current?.abort();
      setCheck({ kind: 'off' });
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
        const grams = weighedRef.current?.grams;
        answers.current = { first: r.items, second: null };
        // A new answer replaces portions fixed by hand, so taking the weight back returns to it.
        if (grams) setWeighed({ grams, edited: null });
        const items = request.kind === 'photo' ? estimateFrom(answers.current, grams) : r.items;
        shown.current = items;
        setEstimate(request.kind === 'photo' ? { items, range: grams ? 'weighed' : photoRange } : null);
        setDraft((prev) => ({
          title: r.title,
          slot: prev?.slot ?? slotForTime(new Date()),
          items,
          notes: r.notes,
          warnings: r.warnings,
        }));
        setStatus({ kind: 'ready' });
        // The blend was measured on photos with nothing typed, so only those get the check.
        if (request.kind === 'photo' && !request.hint) startCheck(request, r.items);
      } catch (e) {
        if (controller.signal.aborted) return;
        setStatus({ kind: 'error', message: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
      }
    },
    [input, startCheck, estimateFrom, photoRange],
  );

  useEffect(() => {
    run();
    return () => {
      abort.current?.abort();
      checkAbort.current?.abort();
    };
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
      source: sample ? 'sample' : input.kind === 'known' ? input.source : input.kind,
      thumbnail,
      notes: draft.notes,
      model: check.kind === 'applied' ? `${model} + ${check.model}` : model,
    };
    dispatch({ type: 'saveMeal', meal });
    router.dismissTo({ pathname: '/', params: params.date && params.date !== dayKey(now) ? { date: params.date } : {} });
  };

  const sentHint = hint.trim() || undefined;
  const runAgain = () => run(sentHint);

  const showEstimate = (items: FoodItem[], range: RangeKind) => {
    shown.current = items;
    setDraft((prev) => (prev ? { ...prev, items } : prev));
    setEstimate({ items, range });
  };
  const applyWeight = (grams: number) => {
    if (!draft) return;
    const edited = draft.items !== shown.current;
    setWeighed({ grams, edited: weighed?.edited ?? (edited ? draft.items : null) });
    if (edited) setDraft({ ...draft, items: weighedEstimate(draft.items, null, grams) });
    else if (answers.current) showEstimate(estimateFrom(answers.current, grams), 'weighed');
  };
  const undoWeight = () => {
    if (!draft || !weighed) return;
    setWeighed(null);
    if (weighed.edited) setDraft({ ...draft, items: weighed.edited });
    else if (answers.current) showEstimate(estimateFrom(answers.current), photoRange);
  };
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
            <MealEditor
              draft={draft}
              onChange={setDraft}
              sample={sample}
              range={estimate && draft.items === estimate.items ? estimate.range : undefined}
              note={
                <>
                  <CheckLine
                    camera={camera}
                    check={weighed && check.kind !== 'running' ? { kind: 'off' } : check}
                    onUse={() => {
                      if (check.kind !== 'offered') return;
                      const before = Math.round(sumItems(draft.items).kcal);
                      showEstimate(check.items, photoRange);
                      setCheck({ kind: 'applied', before, after: check.after, model: check.model });
                    }}
                  />
                  {input.kind === 'photo' && draft.items.length > 0 ? <WeighCheck grams={weighed?.grams} onWeight={applyWeight} onUndo={undoWeight} /> : null}
                </>
              }
            />
            {input.kind === 'photo' ? (
              <View style={{ marginTop: space.xl, gap: space.sm }}>
                <Field
                  label="Something the photo can't show?"
                  placeholder="Cooked in butter, it's a large bowl..."
                  value={hint}
                  onChangeText={setHint}
                  maxLength={MAX_HINT}
                />
                <Button title="Estimate again" kind="secondary" onPress={runAgain} disabled={!sentHint} />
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
                  <Button title="Try again" onPress={runAgain} style={styles.centerButton} />
                </>
              ) : null}
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function CheckLine({ check, camera, onUse }: { check: Check; camera: Camera; onUse: () => void }) {
  const c = useColors();
  if (check.kind === 'off') return null;
  return (
    <View style={[styles.check, { backgroundColor: c.bg }]} accessibilityLiveRegion="polite">
      {check.kind === 'running' ? (
        <>
          <ActivityIndicator color={c.primary} size="small" />
          <T v="small" muted style={{ flex: 1 }}>
            A second model is checking the total. You can add the meal now or wait.
          </T>
        </>
      ) : check.kind === 'applied' ? (
        <T v="small" muted style={{ flex: 1 }}>
          Blended with a second model's estimate: {check.before} to {check.after} kcal.{' '}
          {camera === 'rig'
            ? 'On 507 lab-weighed dishes, the blend cut the average miss from 31.8% to 29.6%.'
            : 'On 705 phone photos of weighed meals, estimates like this missed by 18% on average.'}
        </T>
      ) : (
        <>
          <T v="small" muted style={{ flex: 1 }}>
            A second model's check suggests {check.after} kcal for the foods as first estimated.
          </T>
          <Button title="Use it" kind="secondary" onPress={onUse} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, padding: space.md, borderRadius: 14 },
  photo: { width: '100%', height: 300 },
  close: { position: 'absolute', left: space.lg },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 22, paddingBottom: space.lg, minHeight: 420 },
  overlap: { marginTop: -30 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxl },
  centerButton: { marginTop: space.lg, alignSelf: 'stretch' },
});
