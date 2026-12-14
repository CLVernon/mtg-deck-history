import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Image, ScrollView, StyleSheet, View } from 'react-native';

import { NavLinks, type NavTab } from './NavLinks';
import { Text, useTheme } from './Themed';

/**
 * The navigation rail shown instead of the bottom tab bar on wide screens.
 * Renders the same entries as the phone menu (see NavLinks); tab pages are
 * reached through the navigator so tab-press behaviour is preserved.
 */
export function SideNav({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const activeTab = state.routes[state.index]?.name as NavTab | undefined;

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
        <NavLinks
          activeTab={activeTab ?? null}
          onPage={(page) => {
            const route = state.routes.find((r) => r.name === page.tab);
            if (!route) return;
            const focused = route.name === activeTab;
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          }}
        />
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
