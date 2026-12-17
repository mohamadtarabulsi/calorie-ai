import Ionicons from '@expo/vector-icons/Ionicons';
import { Asset } from 'expo-asset';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Field, Line, Row, Screen, Section, T } from '@/components/ui';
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
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Option
          icon="camera-outline"
          title="Take a photo"
          detail={Platform.OS === 'web' ? 'Opens the camera on phones' : 'Best from above, with the whole plate in view'}
          loading={busy === 'camera'}
          onPress={() => choose('camera')}
        />
        <Line />
        <Option icon="images-outline" title="Choose a photo" loading={busy === 'library'} onPress={() => choose('library')} />
      </View>

      <Section title="Or describe it">
        <View style={{ gap: space.md }}>
          <Field
            placeholder="2 scrambled eggs, a slice of sourdough with butter, black coffee"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX_TEXT}
            style={{ minHeight: 88, textAlignVertical: 'top' }}
            accessibilityLabel="Describe the meal"
            onSubmitEditing={describe}
          />
          <Button title="Estimate" onPress={describe} disabled={text.trim().length < 2} />
        </View>
      </Section>

      <Section title="Try a sample meal">
        <T v="small" muted style={{ marginBottom: space.md }}>
          These dishes were weighed for the Nutrition5k study, so you can see the estimate next to the measured answer.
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
        <T style={{ color: c.over, marginTop: space.lg }} accessibilityRole="text">
          {error}
        </T>
      ) : null}
    </Screen>
  );
}

function Option({
  icon,
  title,
  detail,
  onPress,
  loading,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail?: string;
  onPress: () => void;
  loading?: boolean;
}) {
  const c = useColors();
  return (
    <Row onPress={onPress} accessibilityLabel={title} style={{ opacity: loading ? 0.5 : 1 }}>
      <View style={[styles.icon, { backgroundColor: c.surface }]}>
        <Ionicons name={icon} size={22} color={c.text} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="label">{title}</T>
        {detail ? (
          <T v="small" muted>
            {detail}
          </T>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Row>
  );
}

const styles = StyleSheet.create({
  icon: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  samples: { flexDirection: 'row', gap: space.md },
  sample: { flex: 1, gap: space.xs },
  sampleImage: { width: '100%', aspectRatio: 4 / 3, borderRadius: 10, overflow: 'hidden' },
});
