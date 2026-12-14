import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { symbolName, type IconName } from './icons';
import { Text, useTheme } from './Themed';
import { pressFeedback } from './ui';

/** A labelled group of navigation entries, shared by the wide side rail and the phone menu. */
export function NavSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text muted style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** One navigation entry: icon, label, optional detail line, highlighted when it is the current page. */
export function NavItem({
  icon,
  label,
  detail,
  active = false,
  onPress,
  accessibilityLabel,
  testID,
}: {
  icon: IconName;
  label: string;
  detail?: string;
  active?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={(s) => [styles.item, active && { backgroundColor: theme.tintSoft }, pressFeedback(s)]}>
      <SymbolView name={symbolName(icon)} tintColor={active ? theme.tint : theme.textSecondary} size={22} />
      <View style={styles.itemText}>
        <Text style={[styles.itemLabel, { color: active ? theme.tint : theme.text }]}>{label}</Text>
        {detail ? (
          <Text muted style={styles.itemDetail}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 2 },
  sectionTitle: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 12, paddingBottom: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12 },
  itemText: { flex: 1 },
  itemLabel: { fontSize: 15, fontWeight: '600' },
  itemDetail: { fontSize: 12, marginTop: 1 },
});
