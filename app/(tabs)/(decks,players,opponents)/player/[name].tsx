import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { PlayDrawCard, RecentForm, RecordBarList, RecordTiles } from '@/components/Stats';
import { Card, EmptyState, Loading, Pager, Screen, SectionTitle, Split } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { groupBy, summarize } from '@/lib/analytics';
import { pageSlice } from '@/lib/paging';
import { listMatchesForOpponent } from '@/lib/repo';

const MATCHES_PER_PAGE = 10;

export default function PlayerScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const router = useRouter();
  const [page, setPage] = useState(0);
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
    <Screen width="wide">
      <Stack.Screen options={{ title: name ?? 'Player' }} />
      {matches.length === 0 ? (
        <EmptyState icon="players" title="No matches against this player" />
      ) : (
        <Split
          main={
            <>
              <RecordTiles record={record} />
              <RecentForm matches={matches} />
              <PlayDrawCard matches={matches} />
              <SectionTitle>Match history</SectionTitle>
              <View style={styles.list}>
                {pageSlice(matches, page, MATCHES_PER_PAGE).map((m) => (
                  <MatchRow key={m.id} match={m} mode="player" />
                ))}
              </View>
              <Pager page={page} total={matches.length} pageSize={MATCHES_PER_PAGE} onChange={setPage} />
            </>
          }
          side={
            <>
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
            </>
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
});
