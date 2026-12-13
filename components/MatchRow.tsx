import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { OutcomeBadge } from './Stats';
import { Text, useTheme } from './Themed';

import { matchOutcome } from '@/lib/analytics';
import type { MatchWithContext } from '@/lib/types';
import { versionTitle } from '@/lib/versions';

export type MatchRowMode = 'deck' | 'player' | 'opponentDeck' | 'full';

/**
 * A single match in a history list. `mode` chooses which facts to show so a
 * screen already scoped to a deck or player doesn't repeat them.
 */
export function MatchRow({ match, mode = 'deck' }: { match: MatchWithContext; mode?: MatchRowMode }) {
  const theme = useTheme();
  const router = useRouter();
  const outcome = matchOutcome(match);
  const games = `${match.game_wins}-${match.game_losses}${match.game_draws ? `-${match.game_draws}` : ''}`;
  const version = versionTitle({ ...match, label: match.version_label }, ' ');
  const opponent = match.opponent_name || 'Unknown player';
  const oppDeck = match.opponent_deck || 'Unknown deck';

  const title =
    mode === 'player'
      ? `${match.deck_name} vs ${oppDeck}`
      : mode === 'opponentDeck'
        ? `${match.deck_name} vs ${opponent}`
        : mode === 'full'
          ? `${match.deck_name} vs ${oppDeck}`
          : `vs ${oppDeck}`;
  const details = [
    mode === 'deck' || mode === 'full' ? opponent : null,
    match.event || null,
    mode === 'deck' || mode === 'player' || mode === 'opponentDeck' ? version : null,
    match.play_draw === 'play' ? 'on the play' : match.play_draw === 'draw' ? 'on the draw' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/deck/[deckId]/match/[matchId]', params: { deckId: match.deck_id, matchId: match.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text muted style={styles.details} numberOfLines={1}>
          {details}
        </Text>
        <Text muted style={styles.details}>
          {match.played_at}
        </Text>
      </View>
      <View style={styles.right}>
        <OutcomeBadge outcome={outcome} />
        <Text style={styles.games}>{games}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 15, fontWeight: '600' },
  details: { fontSize: 12 },
  right: { alignItems: 'flex-end', gap: 4 },
  games: { fontSize: 15, fontWeight: '600' },
});
