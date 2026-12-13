import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Themed';
import { EmptyState, ListItem, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRate, formatRecord, groupBy, matchWinRate } from '@/lib/analytics';
import { listAllMatches } from '@/lib/repo';

export default function OpponentDecksScreen() {
  const router = useRouter();
  const { data: matches, loading } = useFocusedQuery((db) => listAllMatches(db));
  const decks = useMemo(
    () => (matches ? groupBy(matches, (m) => m.opponent_deck, (m) => m.opponent_deck, { emptyLabel: 'Unknown deck' }) : []),
    [matches]
  );

  return (
    <Screen>
      {loading ? (
        <Loading />
      ) : decks.length === 0 ? (
        <EmptyState title="No opponent decks yet" body="Archetypes appear here once you log matches with an opponent deck." />
      ) : (
        <View style={styles.list}>
          <Text muted style={styles.caption}>
            {decks.length} {decks.length === 1 ? 'archetype' : 'archetypes'}, most played first
          </Text>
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
                  : () => router.push({ pathname: '/opponent-deck/[name]', params: { name: d.label } })
              }
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  caption: { fontSize: 13 },
  right: { alignItems: 'flex-end' },
  rate: { fontSize: 16, fontWeight: '700' },
  record: { fontSize: 12 },
});
