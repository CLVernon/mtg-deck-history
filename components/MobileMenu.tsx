import { usePathname, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Image, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavLinks, tabForPath } from './NavLinks';
import { Text, useTheme } from './Themed';
import { IconButton } from './ui';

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
  const [progress] = useState(() => new Animated.Value(0));
  const panelWidth = Math.min(320, Math.round(width * 0.84));

  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 220, useNativeDriver: false }).start();
  }, [visible, progress]);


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
            <NavLinks activeTab={tabForPath(pathname)} onPage={(page) => router.navigate(page.href)} beforeNavigate={onClose} />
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
