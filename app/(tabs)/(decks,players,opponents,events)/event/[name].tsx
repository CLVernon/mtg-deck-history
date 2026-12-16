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
import { eventTitle, formatDaySpan, groupEvents, isCasualEvent, sameEvent } from '@/lib/events';
import { pageSlice } from '@/lib/paging';
import { listMatchesForEvent, renameEvent } from '@/lib/repo';

const MATCHES_PER_PAGE = 10;

/** One event (a name on one day, or a casual name across days): its record, every match played, and who and what you faced. */
export default function EventScreen() {
  const params = useLocalSearchParams<{ name: string; date?: string }>();
  const name = params.name ?? '';
  /** The day the event was played; a casual event has none and spans days. */
  const date = params.date && !isCasualEvent(name) ? params.date : null;
  const router = useRouter();
  const db = useSQLiteContext();
  const [page, setPage] = useState(0);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: matches, loading } = useFocusedQuery((db) => listMatchesForEvent(db, name, date), [name, date]);
  const record = useMemo(() => summarize(matches ?? []), [matches]);
  const summary = useMemo(() => groupEvents(matches ?? [])[0], [matches]);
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
    if (to === '' || name === '' || sameEvent(to, name)) return;
    setBusy(true);
    try {
      const n = await renameEvent(db, name, to, date);
      await notifyAsync('Event renamed', `${n} ${n === 1 ? 'match' : 'matches'} now under “${eventTitle(to, date)}”.`);
      router.replace({ pathname: '/event/[name]', params: date === null || isCasualEvent(to) ? { name: to } : { name: to, date } });
    } finally {
      setBusy(false);
    }
  };

  if (loading || !matches) return <Loading />;

  return (
    <Screen width="wide">
      <Stack.Screen options={{ title: name !== '' ? eventTitle(name, date) : 'Event' }} />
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
                  {date === null
                    ? 'Renaming moves every match of this event, on every device.'
                    : 'Renaming moves every match of this event on this day, on every device. Matches under the same name on other days keep theirs.'}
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
