import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { Text } from './Themed';
import { Button } from './ui';
import { useColorScheme } from './useColorScheme';

import { useBreakpoint } from '@/hooks/useBreakpoint';
import { accentFor } from '@/lib/accent';
import { formatRate, formatRecord, matchWinRate, type Record } from '@/lib/analytics';
import type { Deck, DeckVersion } from '@/lib/types';
import { versionName, versionTitle } from '@/lib/versions';

/**
 * The banner at the top of a deck page: the deck's accent gradient, name,
 * format and archetype, the current version, the overall record and the two
 * main actions.
 */
export function DeckHero({
  deck,
  latest,
  record,
  overall,
  onLogMatch,
  onAnalytics,
}: {
  deck: Deck;
  latest?: DeckVersion;
  /** Matches with the current version: the headline, like the deck list. */
  record: Record;
  /** Over every version; shown as a footnote when it adds anything. */
  overall: Record;
  onLogMatch: () => void;
  onAnalytics: () => void;
}) {
  const accent = accentFor(deck.name, useColorScheme());
  const bp = useBreakpoint();
  const tags = [deck.format, deck.archetype].filter(Boolean) as string[];

  return (
    <LinearGradient
      colors={[accent.from, accent.to]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.hero, bp.wide && styles.heroWide]}>
      <View style={[styles.orb, styles.orbLarge]} pointerEvents="none" />
      <View style={[styles.orb, styles.orbSmall]} pointerEvents="none" />
      <View style={[styles.top, !bp.compact && styles.topRow]}>
        <View style={styles.titleBlock}>
          <View style={styles.tags}>
            {tags.map((t) => (
              <View key={t} style={styles.tag}>
                <Text style={styles.tagText}>{t}</Text>
              </View>
            ))}
            {latest ? (
              <View style={[styles.tag, styles.tagStrong]}>
                <Text style={styles.tagText}>{versionTitle(latest, ' · ')}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.name, bp.wide && styles.nameWide]}>{deck.name}</Text>
        </View>
        <View style={[styles.record, !bp.compact && styles.recordRight]}>
          <Text style={[styles.rate, bp.wide && styles.rateWide]}>{formatRate(matchWinRate(record))}</Text>
          <Text style={styles.recordText}>
            {record.matches === 0
              ? latest
                ? `No matches with ${versionName(latest)} yet`
                : 'No matches yet'
              : `${formatRecord(record)} · ${record.matches} ${record.matches === 1 ? 'match' : 'matches'}${latest ? ` with ${versionName(latest)}` : ''}`}
          </Text>
          {overall.matches > record.matches ? (
            <Text style={styles.overallText}>
              All versions: {formatRecord(overall)} · {formatRate(matchWinRate(overall))} over {overall.matches} matches
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <Button title="Log match" icon="add" tone="light" toneColor={accent.from} onPress={onLogMatch} disabled={!latest} style={styles.action} />
        <Button title="Analytics" icon="analytics" tone="glass" onPress={onAnalytics} disabled={overall.matches === 0} style={styles.action} />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 20, padding: 20, gap: 18, overflow: 'hidden' },
  heroWide: { padding: 28, gap: 22 },
  orb: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.09)' },
  orbLarge: { width: 320, height: 320, right: -90, top: -160 },
  orbSmall: { width: 160, height: 160, left: -50, bottom: -90 },
  top: { gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  titleBlock: { gap: 10, flex: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  tagStrong: { backgroundColor: 'rgba(255,255,255,0.3)' },
  tagText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  name: { color: '#ffffff', fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  nameWide: { fontSize: 36 },
  record: { gap: 2 },
  recordRight: { alignItems: 'flex-end' },
  rate: { color: '#ffffff', fontSize: 36, fontWeight: '800', letterSpacing: -1 },
  rateWide: { fontSize: 44 },
  recordText: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '500' },
  overallText: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  action: { flexGrow: 1, minWidth: 140 },
});
