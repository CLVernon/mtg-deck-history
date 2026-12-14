import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';

import { symbolName, type IconName } from './icons';
import { Text, useTheme } from './Themed';
import { pressFeedback } from './ui';

import { ISSUES_URL } from '@/constants/app';

/**
 * The navigation rail shown instead of the bottom tab bar on wide screens:
 * app name, the three tabs, and shortcuts to the utility screens that the
 * phone layout keeps behind header buttons.
 */
export function SideNav({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const router = useRouter();

  return (
    <View style={[styles.rail, { backgroundColor: theme.rail, borderRightColor: theme.border }]}>
      <View style={styles.brand}>
        <Image source={require('../assets/images/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <View>
          <Text style={styles.brandTitle}>Deck History</Text>
          <Text muted style={styles.brandSub}>
            Magic: The Gathering
          </Text>
        </View>
      </View>

      <View style={styles.items}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const label = typeof options.title === 'string' ? options.title : route.name;
          const color = focused ? theme.tabIconSelected : theme.tabIconDefault;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              testID={options.tabBarButtonTestID}
              style={(s) => [styles.item, focused && { backgroundColor: theme.tintSoft }, pressFeedback(s)]}>
              {options.tabBarIcon ? options.tabBarIcon({ focused, color, size: 22 }) : null}
              <Text style={[styles.itemLabel, { color: focused ? theme.tint : theme.text }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <RailLink icon="add" label="New deck" onPress={() => router.push('/deck/new')} />
        <RailLink icon="backup" label="Backup & transfer" onPress={() => router.push('/backup')} />
        <RailLink icon="sync" label="GitHub sync" onPress={() => router.push('/github-sync')} />
        <RailLink icon="feedback" label="Report an issue or suggestion" onPress={() => void Linking.openURL(ISSUES_URL)} />
      </View>
    </View>
  );
}

function RailLink({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={(s) => [styles.item, styles.link, pressFeedback(s)]}>
      <SymbolView name={symbolName(icon)} tintColor={theme.textSecondary} size={20} />
      <Text muted style={styles.linkLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

export const RAIL_WIDTH = 248;

const styles = StyleSheet.create({
  rail: {
    width: RAIL_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingVertical: 20,
    paddingHorizontal: 14,
    gap: 18,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingBottom: 6 },
  logo: { width: 40, height: 40, borderRadius: 11 },
  brandTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  brandSub: { fontSize: 12 },
  items: { gap: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12 },
  itemLabel: { fontSize: 15, fontWeight: '600' },
  footer: { marginTop: 'auto', gap: 2 },
  link: { paddingVertical: 9 },
  linkLabel: { fontSize: 14, fontWeight: '500' },
});
