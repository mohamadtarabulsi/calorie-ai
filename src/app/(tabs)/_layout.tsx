import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { font, useColors } from '@/lib/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['sunny', 'sunny-outline'],
  history: ['bar-chart', 'bar-chart-outline'],
  activity: ['flame', 'flame-outline'],
  profile: ['person', 'person-outline'],
};

/** Four tabs with a round add button in the middle, which opens "Add a meal" for the day on screen. */
function TabBar({ state, descriptors, navigateToTab, insets }: BottomTabBarProps) {
  const c = useColors();
  const focused = state.routes[state.index];
  const date = (focused.params as { date?: string } | undefined)?.date;

  const tab = (index: number) => {
    const route = state.routes[index];
    const on = index === state.index;
    const title = descriptors[route.key]?.options.title ?? route.name;
    const [active, idle] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline'];
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={title}
        onPress={() => navigateToTab(route.key)}
        style={styles.tab}>
        <Ionicons name={on ? active : idle} size={24} color={on ? c.text : c.faint} />
        <Text style={[styles.label, { color: on ? c.text : c.faint }]}>{title}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.bar, { backgroundColor: c.card, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 10) }]}>
      {tab(0)}
      {tab(1)}
      <View style={styles.tab}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a meal"
          onPress={() => router.push({ pathname: '/add', params: date ? { date } : {} })}
          style={({ pressed }) => [styles.fab, { backgroundColor: c.primary, borderColor: c.bg, opacity: pressed ? 0.85 : 1 }]}>
          <Ionicons name="add" size={32} color={c.onPrimary} />
        </Pressable>
      </View>
      {state.routes.slice(2).map((_, i) => tab(i + 2))}
    </View>
  );
}

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="history" options={{ title: 'History' }} />
      <Tabs.Screen name="activity" options={{ title: 'Exercise' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  label: { fontFamily: font.extra, fontSize: 11.5 },
  fab: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -30,
  },
});
