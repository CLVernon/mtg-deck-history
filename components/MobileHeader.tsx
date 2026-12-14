import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MobileMenu } from './MobileMenu';
import { Text, useTheme } from './Themed';
import { IconButton } from './ui';

/**
 * Header for the first screen of each tab on phones and tablets: the app
 * mark and the page title on the left, the screen's own action (if any) and
 * a menu button on the right. The menu holds everything the wide layout
 * keeps in its side rail. Wide screens hide this header and show the rail
 * instead; sub pages use the stack's own header with a back button.
 */
/** The parts of a stack header's props this header reads (structurally typed so no navigator package is imported). */
type HeaderProps = {
  options: { title?: string; headerRight?: (props: { tintColor?: string; canGoBack: boolean }) => ReactNode };
  route: { name: string };
};

export function MobileHeader({ options, route }: HeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const title = typeof options.title === 'string' ? options.title : route.name;
  const action = options.headerRight?.({ tintColor: theme.tint, canGoBack: false });

  return (
    <View style={[styles.header, { paddingTop: insets.top, backgroundColor: theme.rail, borderBottomColor: theme.border }]}>
      <View style={styles.bar}>
        <View style={styles.brand}>
          <Image source={require('../assets/images/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
        </View>
        <View style={styles.actions}>
          {action}
          <IconButton icon="menu" label="Menu" color={theme.text} onPress={() => setOpen(true)} />
        </View>
      </View>
      <MobileMenu visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, gap: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  logo: { width: 32, height: 32, borderRadius: 9 },
  title: { fontSize: 19, fontWeight: '700', letterSpacing: -0.2, flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
