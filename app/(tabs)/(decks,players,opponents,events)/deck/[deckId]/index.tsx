import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DeckHero } from '@/components/DeckHero';
import { MatchRow } from '@/components/MatchRow';
import { RecentForm, RecordTiles } from '@/components/Stats';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, EmptyState, IconButton, ListItem, Loading, Pager, Screen, SectionTitle, Split, Tag } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { useKeyCardArt } from '@/hooks/useKeyCardArt';
import { formatRecord, summarize } from '@/lib/analytics';
import { formatDaySpan, groupEvents } from '@/lib/events';
import { pageSlice } from '@/lib/paging';
import { getDeck, listMatchesForDeck, listVersions } from '@/lib/repo';
import { versionName, versionTitle, versionsPlayed } from '@/lib/versions';

const MATCHES_PER_PAGE = 10;
/** How many of the deck's latest events the deck page shows. */
const RECENT_EVENTS = 5;

export default function DeckScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const router = useRouter();
  const theme = useTheme();
  const { data, loading, reload } = useFocusedQuery(
    async (db) => {
      const [deck, versions, matches] = await Promise.all([getDeck(db, id), listVersions(db, id), listMatchesForDeck(db, id)]);
      return { deck, versions, matches };
    },
    [id]
  );
  const heroDecks = useMemo(() => (data?.deck ? [data.deck] : null), [data]);
  useKeyCardArt(heroDecks, reload);
  const [page, setPage] = useState(0);
  const record = useMemo(() => summarize(data?.matches ?? []), [data]);
  const latestId = data?.versions[0]?.id;
  const latestRecord = useMemo(() => summarize((data?.matches ?? []).filter((m) => m.version_id === latestId)), [data, latestId]);
  // The events this deck has played, newest first, each with this deck's record there.
  const events = useMemo(() => groupEvents(data?.matches ?? []), [data]);

  if (loading || !data) return <Loading />;
  const { deck, versions, matches } = data;
  if (!deck) return <EmptyState title="Deck not found" />;

  const hasVersion = versions.length > 0;
  const latest = versions[0];

  const stats =
    matches.length > 0 && hasVersion ? (
      <>
        <SectionTitle
          action={
            latestRecord.matches > 0 ? (
              <Button
                title="Analytics"
                variant="ghost"
                onPress={() =>
                  router.push({ pathname: '/deck/[deckId]/analytics', params: { deckId: id, version: String(latest.id) } })
                }
              />
            ) : undefined
          }>
          Current version · {versionName(latest)}
        </SectionTitle>
        {latestRecord.matches > 0 ? (
          <RecordTiles record={latestRecord} />
        ) : (
          <Text muted>No matches logged with {versionName(latest)} yet.</Text>
        )}
        {versions.length > 1 ? (
          <>
            <SectionTitle>All versions</SectionTitle>
            <RecordTiles record={record} />
          </>
        ) : null}
      </>
    ) : null;

  const matchHistory = (
    <>
      <SectionTitle
        action={
          matches.length > 0 ? (
            <Button
              title="Search & filter"
              variant="ghost"
              onPress={() => router.push({ pathname: '/deck/[deckId]/matches', params: { deckId: id } })}
            />
          ) : undefined
        }>
        Match history
      </SectionTitle>
      {matches.length === 0 ? (
        <Text muted style={{ color: theme.textSecondary }}>
          No matches logged yet.
        </Text>
      ) : (
        <>
          <View style={styles.list}>
            {pageSlice(matches, page, MATCHES_PER_PAGE).map((m) => (
              <MatchRow key={m.id} match={m} mode="deck" />
            ))}
          </View>
          <Pager page={page} total={matches.length} pageSize={MATCHES_PER_PAGE} onChange={setPage} />
        </>
      )}
    </>
  );

  const versionList = (
    <>
      <SectionTitle
        action={
          hasVersion ? (
            <Button
              title="New version"
              variant="ghost"
              icon="add"
              onPress={() => router.push({ pathname: '/deck/[deckId]/version/new', params: { deckId: id } })}
            />
          ) : undefined
        }>
        Versions
      </SectionTitle>
      {!hasVersion ? (
        <Card>
          <Text style={styles.emptyTitle}>Create the first version</Text>
          <Text muted>Paste a Moxfield link for the list you are playing. You can log matches once a version exists.</Text>
          <Button
            title="Add version 1"
            onPress={() => router.push({ pathname: '/deck/[deckId]/version/new', params: { deckId: id } })}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {versions.map((v) => (
            <ListItem
              key={v.id}
              title={versionTitle(v)}
              subtitle={[
                `${v.match_count} ${v.match_count === 1 ? 'match' : 'matches'}`,
                `${v.guide_count} sideboard ${v.guide_count === 1 ? 'plan' : 'plans'}`,
                v.created_at.slice(0, 10),
              ].join(' · ')}
              right={v.id === latest.id ? <Tag label="Current" color={theme.tint} background={theme.tintSoft} /> : undefined}
              onPress={() =>
                router.push({ pathname: '/deck/[deckId]/version/[versionId]', params: { deckId: id, versionId: v.id } })
              }
            />
          ))}
        </View>
      )}
    </>
  );

  const recentEvents =
    events.length > 0 ? (
      <>
        <SectionTitle action={<Button title="All events" variant="ghost" onPress={() => router.push('/events')} />}>Recent events</SectionTitle>
        <View style={styles.list}>
          {events.slice(0, RECENT_EVENTS).map((e) => (
            <ListItem
              key={e.id}
              title={e.label}
              subtitle={`${formatDaySpan(e.first, e.last)} · ${versionsPlayed(e.matches)}`}
              right={
                <Text style={styles.eventRecord}>{formatRecord(e.record)}</Text>
              }
              onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.id } })}
            />
          ))}
        </View>
      </>
    ) : null;

  return (
    <Screen width="wide">
      <Stack.Screen
        options={{
          title: deck.name,
          headerRight: () => (
            <IconButton
              icon="edit"
              label="Edit deck"
              onPress={() => router.push({ pathname: '/deck/[deckId]/edit', params: { deckId: id } })}
            />
          ),
        }}
      />
      <DeckHero
        deck={deck}
        latest={latest}
        record={latestRecord}
        overall={record}
        onLogMatch={() => router.push({ pathname: '/deck/[deckId]/match/new', params: { deckId: id } })}
        onAnalytics={() =>
          router.push({
            pathname: '/deck/[deckId]/analytics',
            params: latest && latestRecord.matches > 0 ? { deckId: id, version: String(latest.id) } : { deckId: id },
          })
        }
      />
      {deck.notes ? <Text muted>{deck.notes}</Text> : null}
      {!hasVersion ? versionList : null}
      <Split
        main={
          <>
            {stats}
            <RecentForm matches={matches} />
            {matchHistory}
          </>
        }
        side={
          hasVersion ? (
            <>
              {versionList}
              {recentEvents}
            </>
          ) : (
            recentEvents ?? undefined
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '600' },
  eventRecord: { fontSize: 15, fontWeight: '700' },
});
