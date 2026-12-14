import { Stack, useRouter } from 'expo-router';
import { useMemo } from 'react';

import { DeckCard } from '@/components/DeckCard';
import { Button, EmptyState, Grid, IconButton, Loading, PageHeader, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { useKeyCardArt } from '@/hooks/useKeyCardArt';
import { formatRate } from '@/lib/analytics';
import { listDecks } from '@/lib/repo';

export default function DecksScreen() {
  const router = useRouter();
  const { data: decks, loading, reload } = useFocusedQuery((db) => listDecks(db));
  useKeyCardArt(decks, reload);
  const subtitle = useMemo(() => {
    if (!decks || decks.length === 0) return undefined;
    const wins = decks.reduce((n, d) => n + d.latest_match_wins, 0);
    const losses = decks.reduce((n, d) => n + d.latest_match_losses, 0);
    const matches = decks.reduce((n, d) => n + d.latest_match_count, 0);
    const rate = wins + losses === 0 ? null : wins / (wins + losses);
    return `${decks.length} ${decks.length === 1 ? 'deck' : 'decks'} · ${matches} ${matches === 1 ? 'match' : 'matches'} on current versions · ${formatRate(rate)}`;
  }, [decks]);

  return (
    <Screen width="wide">
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton icon="add" label="New deck" onPress={() => router.push('/deck/new')} />
          ),
        }}
      />
      <PageHeader
        title="Decks"
        subtitle={subtitle}
        actions={<Button title="New deck" icon="add" onPress={() => router.push('/deck/new')} />}
      />
      {loading ? (
        <Loading />
      ) : decks && decks.length === 0 ? (
        <EmptyState
          icon="decks"
          title="No decks yet"
          body="Add the deck you're playing. Each deck keeps a version history, a sideboard guide per version, and your match results."
          action={<Button title="Add your first deck" icon="add" onPress={() => router.push('/deck/new')} />}
        />
      ) : (
        <Grid min={300}>
          {decks?.map((d) => (
            <DeckCard
              key={d.id}
              deck={d}
              onPress={() => router.push({ pathname: '/deck/[deckId]', params: { deckId: d.id } })}
              onLogMatch={() =>
                router.push(
                  d.latest_version_number === null
                    ? { pathname: '/deck/[deckId]/version/new', params: { deckId: d.id } }
                    : { pathname: '/deck/[deckId]/match/new', params: { deckId: d.id } }
                )
              }
            />
          ))}
        </Grid>
      )}
    </Screen>
  );
}
