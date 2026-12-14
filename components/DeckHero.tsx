import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View } from 'react-native';

import { ManaPips } from './ManaPicker';
import { Text } from './Themed';
import { Button } from './ui';
import { useColorScheme } from './useColorScheme';

import { useBreakpoint } from '@/hooks/useBreakpoint';
import { accentFor, withAlpha } from '@/lib/accent';
import { formatRate, formatRecord, matchWinRate, type Record } from '@/lib/analytics';
import { identityName } from '@/lib/mana';
import type { Deck, DeckVersion } from '@/lib/types';
import { versionName, versionTitle } from '@/lib/versions';

/**
 * The banner at the top of a deck page: the deck's colours (its identity,
 * or a colour from its name), its key card's art behind a gradient, name,
 * format and archetype, the current version, the record and the two main
 * actions.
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
  const accent = accentFor(deck, useColorScheme());
  const bp = useBreakpoint();
  const tags = [deck.format, deck.archetype, identityName(deck.colors)].filter(Boolean) as string[];
  const hasArt = deck.key_card_image !== '';
  // With art behind, the gradient fades out to the right so the picture shows through.
  const stops = hasArt
    ? accent.deep.map((c, i, all) => withAlpha(c, all.length === 1 ? 0.75 : 0.96 - (0.6 * i) / (all.length - 1)))
    : accent.deep;

  return (
    <View style={[styles.hero, bp.wide && styles.heroWide, { backgroundColor: accent.deep[0] }]}>
      {hasArt ? (
        <Image source={{ uri: deck.key_card_image }} style={styles.art} resizeMode="cover" accessibilityLabel={`${deck.key_card} art`} />
      ) : null}
      <LinearGradient colors={stops as [string, string, ...string[]]} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={StyleSheet.absoluteFill} />
      {hasArt ? null : (
        <>
          <View style={[styles.orb, styles.orbLarge]} pointerEvents="none" />
          <View style={[styles.orb, styles.orbSmall]} pointerEvents="none" />
        </>
      )}
      <View style={[styles.top, !bp.compact && styles.topRow, bp.wide && styles.topWide]}>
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
          <View style={styles.nameRow}>
            <Text style={[styles.name, bp.wide && styles.nameWide]}>{deck.name}</Text>
            <ManaPips identity={deck.colors} size={bp.wide ? 20 : 16} />
          </View>
          {deck.key_card ? <Text style={styles.keyCard}>Key card: {deck.key_card}</Text> : null}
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
        <Button title="Log match" icon="add" tone="light" toneColor={accent.deep[0]} onPress={onLogMatch} disabled={!latest} style={styles.action} />
        <Button title="Analytics" icon="analytics" tone="glass" onPress={onAnalytics} disabled={overall.matches === 0} style={styles.action} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 20, padding: 20, gap: 18, overflow: 'hidden' },
  heroWide: { padding: 28, gap: 22, minHeight: 220 },
  art: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  orb: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.09)' },
  orbLarge: { width: 320, height: 320, right: -90, top: -160 },
  orbSmall: { width: 160, height: 160, left: -50, bottom: -90 },
  top: { gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  topWide: { flex: 1 },
  titleBlock: { gap: 10, flex: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  tagStrong: { backgroundColor: 'rgba(255,255,255,0.3)' },
  tagText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  name: { color: '#ffffff', fontSize: 28, fontWeight: '800', letterSpacing: -0.6, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 8 },
  nameWide: { fontSize: 36 },
  keyCard: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '500' },
  record: { gap: 2 },
  recordRight: { alignItems: 'flex-end' },
  rate: { color: '#ffffff', fontSize: 36, fontWeight: '800', letterSpacing: -1, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 8 },
  rateWide: { fontSize: 44 },
  recordText: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '500', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  overallText: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  action: { flexGrow: 1, minWidth: 140 },
});
