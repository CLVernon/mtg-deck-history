import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { PlayDrawCard, RecentForm, RecordBarList, RecordTiles } from '@/components/Stats';
import { Text } from '@/components/Themed';
import { Card, EmptyState, ListItem, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { groupBy, summarize } from '@/lib/analytics';
import { listGuideEntriesForOpponentDeck, listMatchesForOpponentDeck } from '@/lib/repo';
import { versionName, versionTitle } from '@/lib/versions';

export default function OpponentDeckScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const router = useRouter();
  const { data, loading } = useFocusedQuery(
    async (db) => {
      const [matches, plans] = await Promise.all([
        listMatchesForOpponentDeck(db, name ?? ''),
        listGuideEntriesForOpponentDeck(db, name ?? ''),
      ]);
      return { matches, plans };
    },
    [name]
  );
  const matches = useMemo(() => data?.matches ?? [], [data]);
  const record = useMemo(() => summarize(matches), [matches]);
  const byMyDeck = useMemo(() => groupBy(matches, (m) => m.deck_name), [matches]);
  const byMyVersion = useMemo(
    () => groupBy(matches, (m) => `${m.deck_id}:${m.version_id}`, (m) => `${m.deck_name} ${versionName(m)}`),
    [matches]
  );
  const byPlayer = useMemo(
    () => groupBy(matches, (m) => m.opponent_name, (m) => m.opponent_name, { emptyLabel: 'Unknown player' }),
    [matches]
  );

  if (loading || !data) return <Loading />;

  return (
    <Screen>
      <Stack.Screen options={{ title: name ?? 'Opponent deck' }} />
      {matches.length === 0 && data.plans.length === 0 ? (
        <EmptyState title="Nothing recorded against this deck" />
      ) : null}

      {matches.length > 0 ? (
        <>
          <RecordTiles record={record} />
          <RecentForm matches={matches} />
          <PlayDrawCard matches={matches} />

          <SectionTitle>My decks against it</SectionTitle>
          <Card>
            <RecordBarList
              groups={byMyDeck}
              onPressGroup={(g) => router.push({ pathname: '/deck/[deckId]', params: { deckId: g.matches[0].deck_id } })}
            />
          </Card>

          {byMyVersion.length > 1 ? (
            <>
              <SectionTitle>By deck version</SectionTitle>
              <Card>
                <RecordBarList
                  groups={byMyVersion}
                  onPressGroup={(g) =>
                    router.push({
                      pathname: '/deck/[deckId]/analytics',
                      params: { deckId: g.matches[0].deck_id, version: g.matches[0].version_id },
                    })
                  }
                />
              </Card>
            </>
          ) : null}

          <SectionTitle>Pilots</SectionTitle>
          <Card>
            <RecordBarList
              groups={byPlayer}
              onPressGroup={(g) =>
                g.key === '' ? undefined : router.push({ pathname: '/player/[name]', params: { name: g.label } })
              }
            />
          </Card>
        </>
      ) : null}

      {data.plans.length > 0 ? (
        <>
          <SectionTitle>Sideboard plans</SectionTitle>
          <View style={styles.list}>
            {data.plans.map((p) => (
              <ListItem
                key={p.id}
                title={`${p.deck_name} ${versionTitle({ ...p, label: p.version_label })}`}
                subtitle={[p.cards_in, p.cards_out].filter((s) => s.trim() !== '').join('\n') || p.notes || 'No cards listed'}
                onPress={() =>
                  router.push({
                    pathname: '/deck/[deckId]/version/[versionId]/guide/[entryId]',
                    params: { deckId: p.deck_id, versionId: p.version_id, entryId: p.id },
                  })
                }
              />
            ))}
          </View>
        </>
      ) : null}

      {matches.length > 0 ? (
        <>
          <SectionTitle>Match history</SectionTitle>
          <View style={styles.list}>
            {matches.map((m) => (
              <MatchRow key={m.id} match={m} mode="opponentDeck" />
            ))}
          </View>
          <Text muted style={styles.caption}>
            Matched on deck name, ignoring case. Keep names consistent to keep stats together.
          </Text>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  caption: { fontSize: 12 },
});
