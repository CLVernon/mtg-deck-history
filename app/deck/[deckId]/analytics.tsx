import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { PlayDrawCard, RecentForm, RecordBarList, RecordTiles } from '@/components/Stats';
import { Text } from '@/components/Themed';
import { Card, Chip, ChipRow, EmptyState, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { currentStreak, groupBy, summarize } from '@/lib/analytics';
import { getDeck, listMatchesForDeck, listVersions } from '@/lib/repo';

export default function DeckAnalyticsScreen() {
  const { deckId, version } = useLocalSearchParams<{ deckId: string; version?: string }>();
  const id = Number(deckId);
  const router = useRouter();
  const [versionId, setVersionId] = useState<number | null>(version ? Number(version) : null);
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
  const byOpponentDeck = useMemo(
    () => groupBy(filtered, (m) => m.opponent_deck, (m) => m.opponent_deck, { emptyLabel: 'Unknown deck' }),
    [filtered]
  );
  const byEvent = useMemo(() => groupBy(filtered, (m) => m.event, (m) => m.event, { emptyLabel: 'No event' }), [filtered]);
  const byPlayer = useMemo(
    () => groupBy(filtered, (m) => m.opponent_name, (m) => m.opponent_name, { emptyLabel: 'Unknown player' }),
    [filtered]
  );
  const byVersion = useMemo(
    () =>
      groupBy(
        data?.matches ?? [],
        (m) => String(m.version_id),
        (m) => `v${m.version_number}${m.version_label ? ` · ${m.version_label}` : ''}`
      ).sort((a, b) => Number(b.key) - Number(a.key)),
    [data]
  );
  const streak = useMemo(() => currentStreak(filtered), [filtered]);

  if (loading || !data) return <Loading />;

  const selectedVersion = data.versions.find((v) => v.id === versionId);
  const scope = selectedVersion ? `v${selectedVersion.version_number}` : 'all versions';

  return (
    <Screen>
      <Stack.Screen options={{ title: `${data.deck?.name ?? 'Deck'} analytics` }} />
      <ChipRow>
        <Chip label="All versions" selected={versionId === null} onPress={() => setVersionId(null)} />
        {data.versions.map((v) => (
          <Chip
            key={v.id}
            label={`v${v.version_number}${v.label ? ` · ${v.label}` : ''}`}
            selected={versionId === v.id}
            onPress={() => setVersionId(v.id)}
          />
        ))}
      </ChipRow>

      {filtered.length === 0 ? (
        <EmptyState title="No matches for this version" body="Log a match with this version to see its numbers." />
      ) : (
        <>
          <RecordTiles record={record} />
          <RecentForm matches={filtered} />
          <PlayDrawCard matches={filtered} />
          {streak && streak.length > 1 ? (
            <Text muted style={styles.caption}>
              Current streak: {streak.length} {streak.outcome === 'W' ? 'wins' : streak.outcome === 'L' ? 'losses' : 'draws'}{' '}
              ({scope})
            </Text>
          ) : null}

          {versionId === null && byVersion.length > 1 ? (
            <>
              <SectionTitle>By version</SectionTitle>
              <Card>
                <RecordBarList groups={byVersion} onPressGroup={(g) => setVersionId(Number(g.key))} />
                <Text muted style={styles.caption}>
                  Tap a version to filter everything below to it.
                </Text>
              </Card>
            </>
          ) : null}

          <SectionTitle>By opponent deck</SectionTitle>
          <Card>
            <RecordBarList
              groups={byOpponentDeck}
              onPressGroup={(g) =>
                g.key === '' ? undefined : router.push({ pathname: '/opponent-deck/[name]', params: { name: g.label } })
              }
            />
          </Card>

          <SectionTitle>By event</SectionTitle>
          <Card>
            <RecordBarList groups={byEvent} />
          </Card>

          <SectionTitle>By opponent</SectionTitle>
          <Card>
            <RecordBarList
              groups={byPlayer}
              onPressGroup={(g) =>
                g.key === '' ? undefined : router.push({ pathname: '/player/[name]', params: { name: g.label } })
              }
            />
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 13 },
});
