import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { PlayDrawCard, RecentForm, RecordBarList, RecordTiles } from '@/components/Stats';
import { Text } from '@/components/Themed';
import { Button, Card, EmptyState, Field, Loading, Pager, Screen, SectionTitle, Split } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { groupBy, summarize } from '@/lib/analytics';
import { notifyAsync } from '@/lib/confirm';
import { formatDaySpan, groupEvents, sameEvent } from '@/lib/events';
import { pageSlice } from '@/lib/paging';
import { listMatchesForEvent, renameEvent } from '@/lib/repo';

const MATCHES_PER_PAGE = 10;

/** One event: its record, every match played, and who and what you faced. */
export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const eventId = id ?? '';
  const router = useRouter();
  const db = useSQLiteContext();
  const [page, setPage] = useState(0);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: matches, loading } = useFocusedQuery((db) => listMatchesForEvent(db, eventId), [eventId]);
  const record = useMemo(() => summarize(matches ?? []), [matches]);
  const summary = useMemo(() => groupEvents(matches ?? [])[0], [matches]);
  const name = summary?.name ?? '';
  const byMyDeck = useMemo(() => groupBy(matches ?? [], (m) => m.deck_name), [matches]);
  const byOpponent = useMemo(
    () => groupBy(matches ?? [], (m) => m.opponent_name, (m) => m.opponent_name, { emptyLabel: 'Unknown player' }),
    [matches]
  );
  const byTheirDeck = useMemo(
    () => groupBy(matches ?? [], (m) => m.opponent_deck, (m) => m.opponent_deck, { emptyLabel: 'Unknown deck' }),
    [matches]
  );

  const rename = async () => {
    const to = newName.trim();
    if (to === '' || !matches || matches.length === 0 || sameEvent(to, name)) return;
    setBusy(true);
    try {
      const n = await renameEvent(db, matches.map((m) => m.id), to);
      await notifyAsync('Event renamed', `${n} ${n === 1 ? 'match' : 'matches'} now under “${to}”.`);
      router.replace({ pathname: '/event/[id]', params: { id: eventId } });
    } finally {
      setBusy(false);
    }
  };

  if (loading || !matches) return <Loading />;

  return (
    <Screen width="wide">
      <Stack.Screen options={{ title: name !== '' ? name : 'Event' }} />
      {matches.length === 0 ? (
        <EmptyState icon="events" title="No matches under this event" />
      ) : (
        <Split
          main={
            <>
              <Text muted>
                {formatDaySpan(summary.first, summary.last)} · {summary.decks.join(', ')}
              </Text>
              <RecordTiles record={record} />
              <RecentForm matches={matches} />
              <PlayDrawCard matches={matches} />
              <SectionTitle>Matches</SectionTitle>
              <View style={styles.list}>
                {pageSlice(matches, page, MATCHES_PER_PAGE).map((m) => (
                  <MatchRow key={m.id} match={m} mode="event" />
                ))}
              </View>
              <Pager page={page} total={matches.length} pageSize={MATCHES_PER_PAGE} onChange={setPage} />
            </>
          }
          side={
            <>
              <SectionTitle>My decks</SectionTitle>
              <Card>
                <RecordBarList
                  groups={byMyDeck}
                  onPressGroup={(g) => router.push({ pathname: '/deck/[deckId]', params: { deckId: g.matches[0].deck_id } })}
                />
              </Card>

              <SectionTitle>Opponents</SectionTitle>
              <Card>
                <RecordBarList
                  groups={byOpponent}
                  onPressGroup={(g) => (g.key === '' ? undefined : router.push({ pathname: '/player/[name]', params: { name: g.label } }))}
                />
              </Card>

              <SectionTitle>Their decks</SectionTitle>
              <Card>
                <RecordBarList
                  groups={byTheirDeck}
                  onPressGroup={(g) =>
                    g.key === '' ? undefined : router.push({ pathname: '/opponent-deck/[name]', params: { name: g.label } })
                  }
                />
              </Card>

              <SectionTitle>Rename</SectionTitle>
              <Card>
                <Text muted style={styles.hint}>
                  Renaming moves every match of this event, on every device. Other events with the same name keep theirs.
                </Text>
                <Field label="New name" value={newName} onChangeText={setNewName} placeholder={name} autoCapitalize="words" />
                <Button title="Rename event" variant="secondary" onPress={() => void rename()} disabled={busy || newName.trim() === ''} />
              </Card>
            </>
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  hint: { marginBottom: 8 },
});
