import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type IconName } from './icons';
import { NavItem, NavSection } from './NavItems';
import { Text, useTheme } from './Themed';
import { IconButton } from './ui';

import { GUIDE_URL, ISSUES_URL } from '@/constants/app';
import { useSyncStatus } from '@/lib/syncManager';
import { syncSummary } from '@/lib/syncStatus';

const PAGES: { icon: IconName; label: string; href: Href; match: (path: string) => boolean }[] = [
  { icon: 'decks', label: 'Decks', href: '/', match: (p) => p === '/' || p.startsWith('/deck') },
  { icon: 'players', label: 'Players', href: '/players', match: (p) => p.startsWith('/player') },
  { icon: 'opponentDecks', label: 'Opponent decks', href: '/opponent-decks', match: (p) => p.startsWith('/opponent-deck') },
];

/**
 * The drawer behind the header's menu button on phones and tablets: the
 * three pages, the utility screens and help links, i.e. everything the wide
 * layout's side rail offers. Slides in from the right over the current page.
 */
export function MobileMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sync = useSyncStatus();
  const [progress] = useState(() => new Animated.Value(0));
  const panelWidth = Math.min(320, Math.round(width * 0.84));

  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 220, useNativeDriver: false }).start();
  }, [visible, progress]);

  const go = (href: Href) => {
    onClose();
    router.navigate(href);
  };
  const open = (url: string) => {
    onClose();
    void Linking.openURL(url);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} style={styles.backdrop} />
        <Animated.View
          style={[
            styles.panel,
            {
              width: panelWidth,
              backgroundColor: theme.rail,
              borderLeftColor: theme.border,
              paddingTop: insets.top + 12,
              paddingBottom: insets.bottom + 16,
              transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [panelWidth, 0] }) }],
            },
          ]}>
          <View style={styles.brand}>
            <Image source={require('../assets/images/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
            <View style={styles.brandText}>
              <Text style={styles.brandTitle}>Deck History</Text>
              <Text muted style={styles.brandSub}>
                Magic: The Gathering
              </Text>
            </View>
            <IconButton icon="close" label="Close menu" color={theme.textSecondary} onPress={onClose} />
          </View>

          <ScrollView contentContainerStyle={styles.sections} bounces={false}>
            <NavSection title="Pages">
              {PAGES.map((page) => {
                const active = page.match(pathname);
                return (
                  <NavItem
                    key={page.label}
                    icon={page.icon}
                    label={page.label}
                    active={active}
                    onPress={() => go(page.href)}
                  />
                );
              })}
            </NavSection>
            <NavSection title="Tools">
              <NavItem icon="add" label="New deck" onPress={() => go('/deck/new')} />
              <NavItem icon="backup" label="Backup & transfer" onPress={() => go('/backup')} />
              <NavItem icon="sync" label="GitHub sync" detail={syncSummary(sync)} onPress={() => go('/github-sync')} />
            </NavSection>
            <NavSection title="Help">
              <NavItem icon="guide" label="How to use the app" onPress={() => open(GUIDE_URL)} />
              <NavItem icon="feedback" label="Report an issue or suggestion" onPress={() => open(ISSUES_URL)} />
            </NavSection>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(8, 10, 20, 0.45)' },
  panel: { height: '100%', borderLeftWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingBottom: 14 },
  brandText: { flex: 1 },
  logo: { width: 40, height: 40, borderRadius: 11 },
  brandTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  brandSub: { fontSize: 12 },
  sections: { gap: 18, paddingBottom: 12 },
});
