import { Pressable, StyleSheet, View } from 'react-native';

import { Text, useTheme } from './Themed';
import { pressFeedback } from './ui';

import { MANA_HEX, MANA_NAMES, MANA_ORDER, identityColors, identityName, normalizeIdentity, type ManaColor } from '@/lib/mana';

/** Five colour pips plus "colourless"; tapping toggles a colour in the identity. */
export function ManaPicker({ value, onChange, label = 'Colour identity' }: { value: string; onChange: (next: string) => void; label?: string }) {
  const theme = useTheme();
  const selected = new Set(identityColors(value));
  const toggle = (c: ManaColor | 'C') => {
    if (c === 'C') {
      onChange(selected.has('C') ? '' : 'C');
      return;
    }
    const next = new Set(selected);
    next.delete('C');
    if (next.has(c)) next.delete(c);
    else next.add(c);
    onChange(normalizeIdentity([...next].join('')));
  };
  const name = identityName(value);
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text muted style={styles.label}>
          {label}
        </Text>
        {name ? (
          <Text muted style={styles.label}>
            {name}
          </Text>
        ) : null}
      </View>
      <View style={styles.row}>
        {[...MANA_ORDER, 'C' as const].map((c) => {
          const on = selected.has(c);
          return (
            <Pressable
              key={c}
              onPress={() => toggle(c)}
              accessibilityRole="button"
              accessibilityLabel={MANA_NAMES[c]}
              accessibilityState={{ selected: on }}
              style={(s) => [
                styles.pip,
                { backgroundColor: MANA_HEX[c], borderColor: on ? theme.text : 'transparent', opacity: on ? 1 : 0.4 },
                pressFeedback(s),
              ]}>
              <Text style={[styles.pipText, { color: c === 'W' ? '#5a4a1c' : '#ffffff' }]}>{c}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Small inline pips, for cards and banners. */
export function ManaPips({ identity, size = 16 }: { identity: string; size?: number }) {
  const colors = identityColors(identity);
  if (colors.length === 0) return null;
  return (
    <View style={[styles.pips, { gap: Math.round(size / 4) }]} accessibilityLabel={identityName(identity)}>
      {colors.map((c) => (
        <View
          key={c}
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: MANA_HEX[c], borderWidth: 1, borderColor: 'rgba(0,0,0,0.2)' }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 13, fontWeight: '500' },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  pip: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  pipText: { fontSize: 15, fontWeight: '800' },
  pips: { flexDirection: 'row', alignItems: 'center' },
});
