import Ionicons from '@expo/vector-icons/Ionicons';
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

import { font, MAX_WIDTH, radius, space, type, useColors } from '@/lib/theme';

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
  padded = true,
  bottomSpace = space.xxl,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  footer?: ReactNode;
  /** False for screens that draw edge to edge, such as a photo at the top. */
  padded?: boolean;
  /** Room under the content, for example for a floating button. */
  bottomSpace?: number;
}) {
  const c = useColors();
  const body = <View style={styles.column}>{children}</View>;
  const pad = { paddingHorizontal: padded ? space.lg : 0, paddingBottom: bottomSpace };
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[styles.scroll, pad]} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, pad, { flex: 1 }]}>{body}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { backgroundColor: c.bg }]}>
          <View style={styles.column}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  style,
  icon,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'plain' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const filled = kind === 'primary';
  const color = filled ? c.onPrimary : kind === 'danger' ? c.over : kind === 'plain' ? c.primary : c.text;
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
        kind === 'secondary' && { backgroundColor: c.card, borderWidth: 1, borderColor: c.line },
        kind === 'danger' && { backgroundColor: c.overSoft },
        (pressed || disabled) && { opacity: 0.5 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Ionicons name={icon} size={20} color={color} /> : null}
          <Text style={[styles.buttonText, { color }, kind === 'plain' && { fontSize: 15 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** A small round button with an icon, used over photos and in headers. */
export function IconButton({
  icon,
  label,
  onPress,
  style,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: c.card, opacity: pressed ? 0.7 : 1 }, style]}>
      <Ionicons name={icon} size={20} color={c.text} />
    </Pressable>
  );
}

export function Bar({ value, max, height = 8, color }: { value: number; max: number; height?: number; color?: string }) {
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
          backgroundColor: over ? c.over : (color ?? c.primary),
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
    <View style={{ gap: 6 }}>
      {label ? <T v="small" muted>{label}</T> : null}
      <TextInput
        placeholderTextColor={c.faint}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, { borderColor: c.line, color: c.text, backgroundColor: c.card }, style]}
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
    <View style={{ gap: 6 }}>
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
              style={[styles.segment, on && { backgroundColor: c.card, borderColor: c.line }]}>
              <Text style={[type.small, { color: on ? c.text : c.muted, fontFamily: on ? font.extra : font.bold }]}>{o.label}</Text>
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

/** A colored pill such as "P 28". */
export function Chip({ label, color, background }: { label: string; color: string; background: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: background }]}>
      <Text style={[styles.chipText, { color }]}>{label}</Text>
    </View>
  );
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

export const styles = StyleSheet.create({
  scroll: { alignItems: 'center' },
  column: { width: '100%', maxWidth: MAX_WIDTH },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, alignItems: 'center' },
  card: { borderRadius: radius.card, borderWidth: 1 },
  button: { minHeight: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttonText: { fontFamily: font.black, fontSize: 17 },
  plainButton: { minHeight: 40, paddingHorizontal: space.sm },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
  input: { borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: font.semibold },
  segmented: { flexDirection: 'row', borderRadius: radius.control, padding: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 11, borderWidth: 1, borderColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md },
  chip: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.chip },
  chipText: { fontFamily: font.extra, fontSize: 11.5, lineHeight: 17 },
});
