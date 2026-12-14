import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { PlayDrawCard, RecentForm, RecordBarList, RecordTiles } from '@/components/Stats';
import { Text } from '@/components/Themed';
import { Card, Chip, ChipRow, EmptyState, ListItem, Loading, Pager, Screen, SectionTitle, Split } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { groupBy, summarize } from '@/lib/analytics';
import { pageSlice } from '@/lib/paging';
import { listGuideEntriesForOpponentDeck, listMatchesForOpponentDeck } from '@/lib/repo';
import { versionName, versionTitle } from '@/lib/versions';

const MATCHES_PER_PAGE = 10;

export default function OpponentDeckScreen() {
  const { name, deck } = useLocalSearchParams<{ name: string; deck?: string }>();
  const router = useRouter();
  const [page, setPage] = useState(0);
  const [deckId, setDeckId] = useState<number | null>(deck ? Number(deck) : null);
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
  const allMatches = useMemo(() => data?.matches ?? [], [data]);
  // Decks of mine that have faced this archetype, most played first.
  const myDecks = useMemo(() => groupBy(allMatches, (m) => String(m.deck_id), (m) => m.deck_name), [allMatches]);
  const matches = useMemo(
    () => allMatches.filter((m) => deckId === null || m.deck_id === deckId),
    [allMatches, deckId]
  );
  const plans = useMemo(
    () => (data?.plans ?? []).filter((p) => deckId === null || p.deck_id === deckId),
    [data, deckId]
  );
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

  const breakdowns = (
    <>
      {byMyDeck.length > 1 ? (
        <>
          <SectionTitle>My decks against it</SectionTitle>
          <Card>
            <RecordBarList
              groups={byMyDeck}
              onPressGroup={(g) => router.push({ pathname: '/deck/[deckId]', params: { deckId: g.matches[0].deck_id } })}
            />
          </Card>
        </>
      ) : null}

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
          onPressGroup={(g) => (g.key === '' ? undefined : router.push({ pathname: '/player/[name]', params: { name: g.label } }))}
        />
      </Card>
    </>
  );

  const sideboardPlans =
    plans.length > 0 ? (
      <>
        <SectionTitle>Sideboard plans</SectionTitle>
        <View style={styles.list}>
          {plans.map((p) => (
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
    ) : null;

  return (
    <Screen width="wide">
      <Stack.Screen options={{ title: name ?? 'Opponent deck' }} />
      {myDecks.length > 1 ? (
        <ChipRow>
          <Chip label="All my decks" selected={deckId === null} onPress={() => setDeckId(null)} />
          {myDecks.map((d) => (
            <Chip
              key={d.key}
              label={d.label}
              selected={deckId === Number(d.key)}
              onPress={() => setDeckId(deckId === Number(d.key) ? null : Number(d.key))}
            />
          ))}
        </ChipRow>
      ) : null}

      {allMatches.length === 0 && data.plans.length === 0 ? (
        <EmptyState icon="opponentDecks" title="Nothing recorded against this deck" />
      ) : matches.length === 0 ? (
        <>
          <EmptyState title="No matches with this deck against it" />
          {sideboardPlans}
        </>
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
                  <MatchRow key={m.id} match={m} mode="opponentDeck" />
                ))}
              </View>
              <Pager page={page} total={matches.length} pageSize={MATCHES_PER_PAGE} onChange={setPage} />
              <Text muted style={styles.caption}>
                Matched on deck name, ignoring case. Keep names consistent to keep stats together.
              </Text>
            </>
          }
          side={
            <>
              {breakdowns}
              {sideboardPlans}
            </>
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  caption: { fontSize: 12 },
});
