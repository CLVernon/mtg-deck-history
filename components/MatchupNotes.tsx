import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { symbolName } from '@/components/icons';
import type { MatchupNote } from '@/lib/sideboarding';

/**
 * A fold-out of the notes written on earlier matches against one opponent
 * deck, collapsed until tapped. Renders nothing when there are no notes.
 */
export function MatchupNotes({ opponentDeck, notes }: { opponentDeck: string; notes: MatchupNote[] }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  if (notes.length === 0) return null;
  return (
    <View style={[styles.notebook, { borderColor: theme.border }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={styles.header}>
        <Text style={styles.title}>
          Previous notes vs {opponentDeck.trim()} ({notes.length})
        </Text>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <SymbolView name={symbolName('chevron')} tintColor={theme.textSecondary} size={18} />
        </View>
      </Pressable>
      {open
        ? notes.map((n) => (
            <View key={n.matchId} style={styles.note}>
              <Text muted style={styles.heading}>
                {n.playedAt} · {n.heading}
              </Text>
              {n.lines.map((line, i) => (
                <Text key={i} style={styles.line}>
                  {line}
                </Text>
              ))}
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notebook: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 14, fontWeight: '600' },
  note: { gap: 2 },
  heading: { fontSize: 12 },
  line: { fontSize: 14 },
});
