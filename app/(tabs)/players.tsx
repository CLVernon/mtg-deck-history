import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Themed';
import { EmptyState, ListItem, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRate, formatRecord, groupBy, matchWinRate } from '@/lib/analytics';
import { listAllMatches } from '@/lib/repo';

export default function PlayersScreen() {
  const router = useRouter();
  const { data: matches, loading } = useFocusedQuery((db) => listAllMatches(db));
  const players = useMemo(
    () => (matches ? groupBy(matches, (m) => m.opponent_name, (m) => m.opponent_name, { emptyLabel: 'Unknown player' }) : []),
    [matches]
  );

  return (
    <Screen>
      {loading ? (
        <Loading />
      ) : players.length === 0 ? (
        <EmptyState title="No opponents yet" body="Players appear here once you log matches with an opponent name." />
      ) : (
        <View style={styles.list}>
          <Text muted style={styles.caption}>
            {players.length} {players.length === 1 ? 'player' : 'players'}, most played first
          </Text>
          {players.map((p) => (
            <ListItem
              key={p.key}
              title={p.label}
              subtitle={`${p.record.matches} ${p.record.matches === 1 ? 'match' : 'matches'} · last ${p.matches[0].played_at}`}
              right={
                <View style={styles.right}>
                  <Text style={styles.rate}>{formatRate(matchWinRate(p.record))}</Text>
                  <Text muted style={styles.record}>
                    {formatRecord(p.record)}
                  </Text>
                </View>
              }
              onPress={
                p.key === ''
                  ? undefined
                  : () => router.push({ pathname: '/player/[name]', params: { name: p.label } })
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
