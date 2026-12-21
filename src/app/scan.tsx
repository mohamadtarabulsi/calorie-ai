import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Card, Field, Screen, Section, T } from '@/components/ui';
import { normalizeBarcode } from '@/core/barcode';
import { putPending } from '@/lib/pending';
import { findProduct, ProductError } from '@/lib/products';
import { space, useColors } from '@/lib/theme';

/** A code to try without a package at hand. */
const EXAMPLE = { code: '3017620422003', name: 'Nutella' };

export default function ScanScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const [permission, askPermission] = useCameraPermissions();
  const [cameraFailed, setCameraFailed] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; offerAdd?: boolean } | null>(null);
  /** The camera reports the same code many times a second, so each one is looked up once. */
  const lastCode = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const c = useColors();

  useEffect(() => () => abort.current?.abort(), []);

  const look = async (code: string) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setMessage(null);
    try {
      const result = await findProduct(code, controller.signal);
      if (controller.signal.aborted) return;
      if (result.kind === 'found') {
        const { title, item, notes } = result.product;
        const pending = putPending({ kind: 'known', source: 'barcode', title, items: [item], notes });
        router.replace({ pathname: '/review', params: { pending, ...(date ? { date } : {}) } });
        return;
      }
      setMessage({
        text:
          result.kind === 'not-found'
            ? `Open Food Facts doesn't have ${code} yet.`
            : `Open Food Facts has ${result.name}, but not its nutrition.`,
        offerAdd: true,
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      lastCode.current = null; // a failed lookup can be scanned again
      setMessage({ text: e instanceof ProductError ? e.message : 'Something went wrong. Please try again.' });
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const onScan = ({ data, type }: { data: string; type: string }) => {
    const code = normalizeBarcode(data, type);
    if (busy || !code || code === lastCode.current) return;
    lastCode.current = code;
    look(code);
  };

  const submit = () => {
    const code = normalizeBarcode(typed);
    if (!code) return setMessage({ text: "That isn't a product barcode. Check the digits under the bars." });
    look(code);
  };

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <View style={[styles.camera, { backgroundColor: c.surface }]}>
        {permission?.granted && !cameraFailed ? (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
              onBarcodeScanned={busy ? undefined : onScan}
              onMountError={() => setCameraFailed(true)}
            />
            <View style={styles.frame} pointerEvents="none" />
          </>
        ) : (
          <View style={styles.cameraOff}>
            <T v="small" muted style={{ textAlign: 'center' }}>
              {cameraFailed
                ? 'No camera here. Type the number instead.'
                : permission && !permission.granted && !permission.canAskAgain
                  ? 'Camera access is off. Turn it on in Settings, or type the number.'
                  : 'Point the camera at the barcode on a package.'}
            </T>
            {permission && !permission.granted && permission.canAskAgain && !cameraFailed ? (
              <Button title="Turn on the camera" kind="secondary" onPress={askPermission} />
            ) : null}
          </View>
        )}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color="#ffffff" />
          </View>
        ) : null}
      </View>

      {message ? (
        <Card style={{ padding: space.lg, gap: space.md, marginTop: space.lg }}>
          <T accessibilityLiveRegion="polite">{message.text}</T>
          {message.offerAdd ? (
            <Button
              title="Photograph or describe it"
              kind="secondary"
              onPress={() => router.replace({ pathname: '/add', params: date ? { date } : {} })}
            />
          ) : null}
        </Card>
      ) : null}

      <Section title="Or type the number">
        <View style={{ gap: space.md }}>
          <Field
            placeholder={EXAMPLE.code}
            value={typed}
            onChangeText={(t) => setTyped(t.replace(/[^\d\s-]/g, ''))}
            keyboardType="number-pad"
            maxLength={20}
            accessibilityLabel="Barcode number"
            onSubmitEditing={submit}
          />
          <Button title="Look it up" onPress={submit} loading={busy} disabled={typed.trim().length === 0} />
          <Button title={`No package nearby? Try ${EXAMPLE.name}`} kind="plain" onPress={() => look(EXAMPLE.code)} disabled={busy} />
        </View>
      </Section>

      <T v="small" muted style={{ marginTop: space.lg }}>
        Nutrition comes from Open Food Facts, a free database that volunteers fill in from labels. Only the barcode is sent.
      </T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { width: '100%', aspectRatio: 4 / 3, borderRadius: 22, overflow: 'hidden', marginTop: space.lg },
  frame: { position: 'absolute', left: '12%', right: '12%', top: '28%', bottom: '28%', borderWidth: 3, borderColor: '#ffffff', borderRadius: 16 },
  cameraOff: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  busy: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
});
