import { Stack, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { SyncBanner } from '@/components/SyncBanner';
import { Text } from '@/components/Themed';
import { Button, EmptyState, IconButton, ListItem, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRate } from '@/lib/analytics';
import { listDecks } from '@/lib/repo';
import { versionTitle } from '@/lib/versions';

export default function DecksScreen() {
  const router = useRouter();
  const { data: decks, loading } = useFocusedQuery((db) => listDecks(db));

  return (
    <Screen>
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
      <SyncBanner />
      {loading ? (
        <Loading />
      ) : decks && decks.length === 0 ? (
        <>
          <EmptyState title="No decks yet" body="Add the deck you're playing. Each deck keeps a version history, a sideboard guide per version, and your match results." />
          <Button title="Add your first deck" onPress={() => router.push('/deck/new')} />
        </>
      ) : (
        <View style={styles.list}>
          {decks?.map((d) => {
            const decided = d.match_wins + d.match_losses;
            const rate = decided === 0 ? null : d.match_wins / decided;
            const version =
              d.latest_version_number === null
                ? 'No versions yet'
                : versionTitle({
                    version_number: d.latest_version_number,
                    minor_number: d.latest_minor_number ?? 0,
                    label: d.latest_version_label,
                  });
            return (
              <ListItem
                key={d.id}
                title={d.name}
                subtitle={[d.format || null, d.archetype || null, version].filter(Boolean).join(' · ')}
                right={
                  <View style={styles.right}>
                    <Text style={styles.rate}>{formatRate(rate)}</Text>
                    <Text muted style={styles.record}>
                      {d.match_wins}-{d.match_losses}
                      {d.match_draws ? `-${d.match_draws}` : ''}
                    </Text>
                  </View>
                }
                onPress={() => router.push({ pathname: '/deck/[deckId]', params: { deckId: d.id } })}
              />
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  right: { alignItems: 'flex-end' },
  rate: { fontSize: 16, fontWeight: '700' },
  record: { fontSize: 12 },
});
