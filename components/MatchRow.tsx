import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { OutcomeBadge } from './Stats';
import { Text, useTheme } from './Themed';
import { pressFeedback } from './ui';

import { matchOutcome } from '@/lib/analytics';
import type { MatchWithContext } from '@/lib/types';
import { versionTitle } from '@/lib/versions';

export type MatchRowMode = 'deck' | 'player' | 'opponentDeck' | 'event' | 'full';

/**
 * A single match in a history list. `mode` chooses which facts to show so a
 * screen already scoped to a deck or player doesn't repeat them.
 */
export function MatchRow({ match, mode = 'deck' }: { match: MatchWithContext; mode?: MatchRowMode }) {
  const theme = useTheme();
  const router = useRouter();
  const outcome = matchOutcome(match);
  const stripe = outcome === 'W' ? theme.good : outcome === 'L' ? theme.bad : theme.neutral;
  const games = `${match.game_wins}-${match.game_losses}${match.game_draws ? `-${match.game_draws}` : ''}`;
  const version = versionTitle({ ...match, label: match.version_label }, ' ');
  const opponent = match.opponent_name || 'Unknown player';
  const oppDeck = match.opponent_deck || 'Unknown deck';

  const title =
    mode === 'player'
      ? `${match.deck_name} vs ${oppDeck}`
      : mode === 'opponentDeck'
        ? `${match.deck_name} vs ${opponent}`
        : mode === 'full' || mode === 'event'
          ? `${match.deck_name} vs ${oppDeck}`
          : `vs ${oppDeck}`;
  const details = [
    mode === 'deck' || mode === 'full' || mode === 'event' ? opponent : null,
    mode === 'event' ? null : match.event || null,
    mode === 'deck' || mode === 'player' || mode === 'opponentDeck' ? version : null,
    match.play_draw === 'play' ? 'on the play' : match.play_draw === 'draw' ? 'on the draw' : null,
    match.mtgo ? 'MTGO' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/deck/[deckId]/match/[matchId]', params: { deckId: match.deck_id, matchId: match.id } })}
      accessibilityRole="button"
      style={(s) => [styles.row, { backgroundColor: theme.card, borderColor: theme.border, boxShadow: theme.shadow }, pressFeedback(s)]}>
      <View style={[styles.stripe, { backgroundColor: stripe }]} />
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
    gap: 12,
    paddingVertical: 12,
    paddingRight: 14,
    paddingLeft: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  stripe: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  title: { fontSize: 15, fontWeight: '600' },
  details: { fontSize: 12 },
  right: { alignItems: 'flex-end', gap: 4 },
  games: { fontSize: 15, fontWeight: '600' },
});
