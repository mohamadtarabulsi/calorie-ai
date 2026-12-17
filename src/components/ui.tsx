import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { MAX_WIDTH, space, type, useColors } from '@/lib/theme';

type Variant = keyof typeof type;

export function T({
  v = 'body',
  muted,
  style,
  children,
  ...rest
}: {
  v?: Variant;
  muted?: boolean;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  selectable?: boolean;
  accessibilityRole?: 'header' | 'text';
  accessibilityLiveRegion?: 'none' | 'polite' | 'assertive';
}) {
  const c = useColors();
  return (
    <Text style={[type[v], { color: muted ? c.muted : c.text }, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'left', 'right'],
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  footer?: ReactNode;
}) {
  const c = useColors();
  const body = <View style={styles.column}>{children}</View>;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { flex: 1 }]}>{body}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { borderTopColor: c.line, backgroundColor: c.bg }]}>
          <View style={styles.column}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'plain' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const filled = kind === 'primary';
  const color = filled ? c.onPrimary : kind === 'danger' ? c.over : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled || !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'plain' && styles.plainButton,
        filled && { backgroundColor: c.primary },
        (kind === 'secondary' || kind === 'danger') && { borderWidth: 1, borderColor: kind === 'danger' ? c.over : c.line },
        (pressed || disabled) && { opacity: 0.55 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={color} /> : <Text style={[type.label, { color }]}>{title}</Text>}
    </Pressable>
  );
}

export function Bar({ value, max, height = 8 }: { value: number; max: number; height?: number }) {
  const c = useColors();
  const share = max > 0 ? value / max : 0;
  const over = share > 1;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: c.track, overflow: 'hidden' }}>
      <View
        style={{
          width: `${Math.min(1, Math.max(0, share)) * 100}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: over ? c.over : c.primary,
        }}
      />
    </View>
  );
}

export function Line({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }, style]} />;
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ marginTop: space.xl }}>
      <View style={styles.sectionHead}>
        <T v="heading" accessibilityRole="header">
          {title}
        </T>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      {label ? <T v="small" muted>{label}</T> : null}
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, { borderColor: c.line, color: c.text, backgroundColor: c.bg }, style]}
      />
    </View>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
}) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      {label ? <T v="small" muted>{label}</T> : null}
      <View accessibilityRole="radiogroup" style={[styles.segmented, { backgroundColor: c.surface }]}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(o.value)}
              style={[styles.segment, on && { backgroundColor: c.bg, borderColor: c.line, borderWidth: 1 }]}>
              <Text style={[type.small, { color: on ? c.text : c.muted, fontWeight: on ? '600' : '400' }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Row({
  children,
  onPress,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  if (!onPress) return <View style={[styles.row, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }, style]}>
      {children}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.xxl, alignItems: 'center' },
  column: { width: '100%', maxWidth: MAX_WIDTH },
  footer: { paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  plainButton: { minHeight: 40, paddingHorizontal: space.sm },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16 },
  segmented: { flexDirection: 'row', borderRadius: 10, padding: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md },
});
