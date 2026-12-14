import { Stack, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { DeckCard } from '@/components/DeckCard';
import { SyncBanner } from '@/components/SyncBanner';
import { Button, EmptyState, Grid, IconButton, Loading, PageHeader, Screen } from '@/components/ui';
import { ISSUES_URL } from '@/constants/app';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRate } from '@/lib/analytics';
import { listDecks } from '@/lib/repo';

export default function DecksScreen() {
  const router = useRouter();
  const bp = useBreakpoint();
  const { data: decks, loading } = useFocusedQuery((db) => listDecks(db));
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
          headerLeft: () => (
            <IconButton icon="backup" label="Backup and transfer" onPress={() => router.push('/backup')} />
          ),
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
      <SyncBanner />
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
            <DeckCard key={d.id} deck={d} onPress={() => router.push({ pathname: '/deck/[deckId]', params: { deckId: d.id } })} />
          ))}
        </Grid>
      )}
      {bp.wide ? null : (
        <View style={styles.footer}>
          <Button title="Report an issue or suggestion" variant="ghost" icon="feedback" onPress={() => void Linking.openURL(ISSUES_URL)} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { alignItems: 'center', marginTop: 8 },
});
