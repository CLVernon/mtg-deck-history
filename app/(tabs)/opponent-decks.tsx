import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Themed';
import { Chip, ChipRow, EmptyState, Grid, ListItem, Loading, PageHeader, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRate, formatRecord, groupBy, matchWinRate } from '@/lib/analytics';
import { listAllMatches, listDecks } from '@/lib/repo';

export default function OpponentDecksScreen() {
  const router = useRouter();
  const [deckId, setDeckId] = useState<number | null>(null);
  const { data, loading } = useFocusedQuery(async (db) => {
    const [matches, myDecks] = await Promise.all([listAllMatches(db), listDecks(db)]);
    return { matches, myDecks };
  });
  // Only decks with matches are worth a filter chip.
  const myDecks = useMemo(() => (data ? data.myDecks.filter((d) => d.match_count > 0) : []), [data]);
  const filtered = useMemo(
    () => (data ? data.matches.filter((m) => deckId === null || m.deck_id === deckId) : []),
    [data, deckId]
  );
  const decks = useMemo(
    () => groupBy(filtered, (m) => m.opponent_deck, (m) => m.opponent_deck, { emptyLabel: 'Unknown deck' }),
    [filtered]
  );
  const selectedDeck = myDecks.find((d) => d.id === deckId);
  const scope = selectedDeck ? `with ${selectedDeck.name}` : 'with all your decks';

  return (
    <Screen width="wide">
      <PageHeader
        title="Opponent decks"
        subtitle={decks.length > 0 ? `${decks.length} ${decks.length === 1 ? 'archetype' : 'archetypes'} faced ${scope}` : undefined}
      />
      {loading || !data ? (
        <Loading />
      ) : data.matches.length === 0 ? (
        <EmptyState
          icon="opponentDecks"
          title="No opponent decks yet"
          body="Archetypes appear here once you log matches with an opponent deck."
        />
      ) : (
        <>
          {myDecks.length > 1 ? (
            <ChipRow>
              <Chip label="All my decks" selected={deckId === null} onPress={() => setDeckId(null)} />
              {myDecks.map((d) => (
                <Chip key={d.id} label={d.name} selected={deckId === d.id} onPress={() => setDeckId(deckId === d.id ? null : d.id)} />
              ))}
            </ChipRow>
          ) : null}
          {decks.length === 0 ? (
            <EmptyState title="No matches with this deck yet" />
          ) : (
            <>
              <Text muted style={styles.caption}>
                Most played first, {scope}
              </Text>
              <Grid min={320}>
                {decks.map((d) => (
                  <ListItem
                    key={d.key}
                    title={d.label}
                    subtitle={`${d.record.matches} ${d.record.matches === 1 ? 'match' : 'matches'} · last ${d.matches[0].played_at}`}
                    right={
                      <View style={styles.right}>
                        <Text style={styles.rate}>{formatRate(matchWinRate(d.record))}</Text>
                        <Text muted style={styles.record}>
                          {formatRecord(d.record)}
                        </Text>
                      </View>
                    }
                    onPress={
                      d.key === ''
                        ? undefined
                        : () =>
                            router.push({
                              pathname: '/opponent-deck/[name]',
                              params: deckId === null ? { name: d.label } : { name: d.label, deck: String(deckId) },
                            })
                    }
                  />
                ))}
              </Grid>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 13 },
  right: { alignItems: 'flex-end' },
  rate: { fontSize: 16, fontWeight: '700' },
  record: { fontSize: 12 },
});
