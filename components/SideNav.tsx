import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Image, Linking, ScrollView, StyleSheet, View } from 'react-native';

import type { IconName } from './icons';
import { NavItem, NavSection } from './NavItems';
import { Text, useTheme } from './Themed';

import { GUIDE_URL, ISSUES_URL } from '@/constants/app';
import { useSyncStatus } from '@/lib/syncManager';
import { syncSummary } from '@/lib/syncStatus';

const TAB_ICONS: Record<string, IconName> = { index: 'decks', players: 'players', 'opponent-decks': 'opponentDecks' };
const TAB_LABELS: Record<string, string> = { 'opponent-decks': 'Opponent decks' };

/**
 * The navigation rail shown instead of the bottom tab bar on wide screens.
 * Same sections as the phone menu: the three pages, the utility screens
 * (with sync status) and help links.
 */
export function SideNav({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const router = useRouter();
  const sync = useSyncStatus();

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

      <ScrollView contentContainerStyle={styles.sections} bounces={false}>
        <NavSection title="Pages">
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const { options } = descriptors[route.key];
            const label = TAB_LABELS[route.name] ?? (typeof options.title === 'string' ? options.title : route.name);
            const onPress = () => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            };
            return (
              <NavItem
                key={route.key}
                icon={TAB_ICONS[route.name] ?? 'decks'}
                label={label}
                active={focused}
                onPress={onPress}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                testID={options.tabBarButtonTestID}
              />
            );
          })}
        </NavSection>
        <NavSection title="Tools">
          <NavItem icon="add" label="New deck" onPress={() => router.push('/deck/new')} />
          <NavItem icon="backup" label="Backup & transfer" onPress={() => router.push('/backup')} />
          <NavItem icon="sync" label="GitHub sync" detail={syncSummary(sync)} onPress={() => router.push('/github-sync')} />
        </NavSection>
        <NavSection title="Help">
          <NavItem icon="guide" label="How to use the app" onPress={() => void Linking.openURL(GUIDE_URL)} />
          <NavItem icon="feedback" label="Report an issue or suggestion" onPress={() => void Linking.openURL(ISSUES_URL)} />
        </NavSection>
      </ScrollView>
    </View>
  );
}

export const RAIL_WIDTH = 264;

const styles = StyleSheet.create({
  rail: {
    width: RAIL_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingTop: 20,
    paddingBottom: 12,
    paddingHorizontal: 12,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingBottom: 22 },
  logo: { width: 40, height: 40, borderRadius: 11 },
  brandTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  brandSub: { fontSize: 12 },
  sections: { gap: 18 },
});
