import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { PlayDrawCard, RecentForm, RecordBarList, RecordTiles } from '@/components/Stats';
import { Card, EmptyState, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { groupBy, summarize } from '@/lib/analytics';
import { listMatchesForOpponent } from '@/lib/repo';

export default function PlayerScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const router = useRouter();
  const { data: matches, loading } = useFocusedQuery((db) => listMatchesForOpponent(db, name ?? ''), [name]);
  const record = useMemo(() => summarize(matches ?? []), [matches]);
  const byTheirDeck = useMemo(
    () => groupBy(matches ?? [], (m) => m.opponent_deck, (m) => m.opponent_deck, { emptyLabel: 'Unknown deck' }),
    [matches]
  );
  const byMyDeck = useMemo(() => groupBy(matches ?? [], (m) => m.deck_name), [matches]);
  const byEvent = useMemo(() => groupBy(matches ?? [], (m) => m.event, (m) => m.event, { emptyLabel: 'No event' }), [matches]);

  if (loading || !matches) return <Loading />;

  return (
    <Screen>
      <Stack.Screen options={{ title: name ?? 'Player' }} />
      {matches.length === 0 ? (
        <EmptyState title="No matches against this player" />
      ) : (
        <>
          <RecordTiles record={record} />
          <RecentForm matches={matches} />
          <PlayDrawCard matches={matches} />

          <SectionTitle>Their decks</SectionTitle>
          <Card>
            <RecordBarList
              groups={byTheirDeck}
              onPressGroup={(g) =>
                g.key === '' ? undefined : router.push({ pathname: '/opponent-deck/[name]', params: { name: g.label } })
              }
            />
          </Card>

          <SectionTitle>My decks</SectionTitle>
          <Card>
            <RecordBarList
              groups={byMyDeck}
              onPressGroup={(g) => router.push({ pathname: '/deck/[deckId]', params: { deckId: g.matches[0].deck_id } })}
            />
          </Card>

          {byEvent.length > 1 ? (
            <>
              <SectionTitle>Events</SectionTitle>
              <Card>
                <RecordBarList groups={byEvent} />
              </Card>
            </>
          ) : null}

          <SectionTitle>Match history</SectionTitle>
          <View style={styles.list}>
            {matches.map((m) => (
              <MatchRow key={m.id} match={m} mode="player" />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
});
