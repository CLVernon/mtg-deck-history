import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { ManaPips } from './ManaPicker';
import { Text, useTheme } from './Themed';
import { Button, Tag, pressFeedback } from './ui';
import { useColorScheme } from './useColorScheme';

import { accentFor, initialsFor } from '@/lib/accent';
import { formatRate } from '@/lib/analytics';
import type { DeckSummary } from '@/lib/types';
import { versionName, versionTitle } from '@/lib/versions';

/** A deck in the Decks grid: identity band, key-card art, name, tags, current-version record. */
export function DeckCard({ deck, onPress, onLogMatch }: { deck: DeckSummary; onPress: () => void; onLogMatch?: () => void }) {
  const theme = useTheme();
  const accent = accentFor(deck, useColorScheme());
  // The card reports the list you are playing now; all-time numbers live on the deck page.
  const decided = deck.latest_match_wins + deck.latest_match_losses;
  const rate = decided === 0 ? null : deck.latest_match_wins / decided;
  const pct = rate === null ? 0 : Math.round(rate * 100);
  const overallDecided = deck.match_wins + deck.match_losses;
  const overall = overallDecided === 0 ? null : deck.match_wins / overallDecided;
  const latest =
    deck.latest_version_number === null
      ? null
      : { version_number: deck.latest_version_number, minor_number: deck.latest_minor_number ?? 0, label: deck.latest_version_label };
  const version = latest ? `Current ${versionTitle(latest)}` : 'No versions yet';
  const versionLabel = latest ? versionName(latest) : 'match';
  const footnote =
    deck.version_count <= 1
      ? `${deck.version_count} version`
      : deck.match_count > deck.latest_match_count
        ? `All versions: ${deck.match_wins}-${deck.match_losses}${deck.match_draws ? `-${deck.match_draws}` : ''} · ${formatRate(overall)} over ${deck.match_count} matches`
        : `${deck.version_count} versions · every match on ${latest ? versionName(latest) : 'the current one'}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={(s) => [styles.card, { backgroundColor: theme.card, borderColor: theme.border, boxShadow: theme.shadow }, pressFeedback(s)]}>
      <LinearGradient colors={accent.stops as [string, string, ...string[]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.band} />
      <View style={styles.body}>
        <View style={styles.head}>
          {deck.key_card_image ? (
            <Image source={{ uri: deck.key_card_image }} style={[styles.avatar, { backgroundColor: accent.soft }]} accessibilityLabel={deck.key_card} />
          ) : (
            <View style={[styles.avatar, { backgroundColor: accent.soft }]}>
              <Text style={[styles.initials, { color: accent.onSoft }]}>{initialsFor(deck.name)}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {deck.name}
              </Text>
              <ManaPips identity={deck.colors} size={14} />
            </View>
            <Text muted style={styles.version} numberOfLines={1}>
              {version}
            </Text>
            <Text muted style={styles.version} numberOfLines={1}>
              {deck.last_played ? `Last played ${deck.last_played}` : 'Not played yet'}
            </Text>
          </View>
        </View>
        <View style={styles.tags}>
          {deck.format ? <Tag label={deck.format} /> : null}
          {deck.archetype ? <Tag label={deck.archetype} /> : null}
        </View>
        <View style={styles.foot}>
          <View>
            <Text style={styles.rate}>{formatRate(rate)}</Text>
            <Text muted style={styles.small}>
              {versionLabel} win rate
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.record}>
              {deck.latest_match_wins}-{deck.latest_match_losses}
              {deck.latest_match_draws ? `-${deck.latest_match_draws}` : ''}
            </Text>
            <Text muted style={styles.small}>
              {deck.latest_match_count} {deck.latest_match_count === 1 ? 'match' : 'matches'}
            </Text>
          </View>
        </View>
        <View style={[styles.track, { backgroundColor: theme.track }]}>
          <View style={[styles.fill, { backgroundColor: accent.from, width: `${pct}%` }]} />
        </View>
        {/* Always one line here so cards in a row share a height. */}
        <Text muted style={styles.small} numberOfLines={1}>
          {footnote}
        </Text>
        {onLogMatch ? (
          <Button title={latest ? 'Log match' : 'Add a version to log matches'} icon="add" variant="secondary" onPress={onLogMatch} style={styles.log} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  band: { height: 6 },
  body: { flex: 1, padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 17, fontWeight: '700' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2, flexShrink: 1 },
  version: { fontSize: 13, marginTop: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, minHeight: 22 },
  log: { marginTop: 2 },
  foot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  rate: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  record: { fontSize: 17, fontWeight: '600' },
  small: { fontSize: 12 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
