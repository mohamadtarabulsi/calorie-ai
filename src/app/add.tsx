import Ionicons from '@expo/vector-icons/Ionicons';
import { Asset } from 'expo-asset';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Field, Screen, Section, T } from '@/components/ui';
import { MAX_TEXT } from '@/lib/limits';
import { pickPhoto, prepareAsset, preparePhoto } from '@/lib/image';
import { putPending, type PendingInput } from '@/lib/pending';
import { SAMPLES } from '@/lib/samples';
import { space, useColors } from '@/lib/theme';

export default function AddScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = useColors();

  const open = (input: PendingInput) => {
    const id = putPending(input);
    router.replace({ pathname: '/review', params: { pending: id, ...(date ? { date } : {}) } });
  };

  const choose = async (source: 'camera' | 'library') => {
    setError(null);
    setBusy(source);
    try {
      const picked = await pickPhoto(source);
      if (picked) {
        const prepared = preparePhoto(picked.uri, picked.width, picked.height);
        prepared.catch(() => {}); // the Review screen reports a failure
        open({ kind: 'photo', previewUri: picked.uri, prepared });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the photo.');
    } finally {
      setBusy(null);
    }
  };

  const sample = (id: string, image: number) => {
    setError(null);
    const prepared = prepareAsset(image);
    prepared.catch(() => {}); // the Review screen reports a failure
    open({ kind: 'photo', previewUri: Asset.fromModule(image).uri, prepared, sampleId: id });
  };

  const describe = () => {
    const t = text.trim();
    if (t.length < 2) return;
    open({ kind: 'text', text: t });
  };

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <View style={styles.tiles}>
        <Tile
          icon="camera"
          title="Take a photo"
          detail={Platform.OS === 'web' ? 'Opens the camera on phones' : 'From above, whole plate in view'}
          primary
          loading={busy === 'camera'}
          onPress={() => choose('camera')}
        />
        <Tile icon="images" title="Choose a photo" detail="From your library" loading={busy === 'library'} onPress={() => choose('library')} />
      </View>

      <Section title="Or describe it">
        <Card style={{ padding: space.md, gap: space.md }}>
          <Field
            placeholder="2 scrambled eggs, a slice of sourdough with butter, black coffee"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX_TEXT}
            style={{ minHeight: 88, textAlignVertical: 'top', backgroundColor: c.surface, borderColor: c.surface }}
            accessibilityLabel="Describe the meal"
            onSubmitEditing={describe}
          />
          <Button title="Estimate" onPress={describe} disabled={text.trim().length < 2} />
        </Card>
      </Section>

      <Section title="Try a sample meal">
        <T v="small" muted style={{ marginBottom: space.md }}>
          These dishes were weighed in a lab for the Nutrition5k study, so you can see the estimate next to the real answer.
        </T>
        <View style={styles.samples}>
          {SAMPLES.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`Sample: ${s.label}`}
              onPress={() => sample(s.id, s.image)}
              disabled={busy !== null}
              style={({ pressed }) => [styles.sample, { opacity: pressed || busy === s.id ? 0.5 : 1 }]}>
              <View style={[styles.sampleImage, { backgroundColor: c.surface }]}>
                <Image source={{ uri: Asset.fromModule(s.image).uri }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
              </View>
              <T v="small" numberOfLines={2}>
                {s.label}
              </T>
            </Pressable>
          ))}
        </View>
      </Section>

      {error ? (
        <T v="small" style={{ color: c.over, marginTop: space.lg }} accessibilityRole="text">
          {error}
        </T>
      ) : null}
    </Screen>
  );
}

function Tile({
  icon,
  title,
  detail,
  onPress,
  loading,
  primary,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  onPress: () => void;
  loading?: boolean;
  primary?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [styles.tile, { flex: 1, opacity: pressed || loading ? 0.6 : 1 }]}>
      <Card style={[styles.tileCard, primary && { backgroundColor: c.primary, borderColor: c.primary }]}>
        <View style={[styles.tileIcon, { backgroundColor: primary ? 'rgba(255,255,255,0.2)' : c.primarySoft }]}>
          <Ionicons name={icon} size={24} color={primary ? c.onPrimary : c.primary} />
        </View>
        <T v="label" style={{ marginTop: space.md, color: primary ? c.onPrimary : c.text }}>
          {title}
        </T>
        <T v="small" style={{ color: primary ? 'rgba(255,255,255,0.85)' : c.muted }}>
          {detail}
        </T>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 10, marginTop: space.lg },
  tile: {},
  tileCard: { padding: space.lg, minHeight: 150 },
  tileIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  samples: { flexDirection: 'row', gap: 10 },
  sample: { flex: 1, gap: 6 },
  sampleImage: { width: '100%', aspectRatio: 1, borderRadius: 16, overflow: 'hidden' },
});
