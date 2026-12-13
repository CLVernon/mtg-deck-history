import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { Text } from '@/components/Themed';
import { Chip, ChipRow, EmptyState, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRecord, summarize } from '@/lib/analytics';
import { getDeck, listMatchesForDeck, listVersions } from '@/lib/repo';
import { versionName } from '@/lib/versions';

export default function DeckMatchesScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const [versionId, setVersionId] = useState<number | null>(null);
  const { data, loading } = useFocusedQuery(
    async (db) => {
      const [deck, versions, matches] = await Promise.all([getDeck(db, id), listVersions(db, id), listMatchesForDeck(db, id)]);
      return { deck, versions, matches };
    },
    [id]
  );
  const filtered = useMemo(
    () => (data ? data.matches.filter((m) => versionId === null || m.version_id === versionId) : []),
    [data, versionId]
  );
  const record = useMemo(() => summarize(filtered), [filtered]);

  if (loading || !data) return <Loading />;

  return (
    <Screen>
      <Stack.Screen options={{ title: `${data.deck?.name ?? 'Deck'} matches` }} />
      <ChipRow>
        <Chip label="All versions" selected={versionId === null} onPress={() => setVersionId(null)} />
        {data.versions.map((v) => (
          <Chip key={v.id} label={versionName(v)} selected={versionId === v.id} onPress={() => setVersionId(v.id)} />
        ))}
      </ChipRow>
      <Text muted style={styles.caption}>
        {filtered.length} {filtered.length === 1 ? 'match' : 'matches'} · {formatRecord(record)}
      </Text>
      {filtered.length === 0 ? (
        <EmptyState title="No matches" />
      ) : (
        <View style={styles.list}>
          {filtered.map((m) => (
            <MatchRow key={m.id} match={m} mode="deck" />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  caption: { fontSize: 13 },
});
