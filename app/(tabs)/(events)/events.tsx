import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Themed';
import { EmptyState, Grid, ListItem, Loading, PageHeader, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRate, formatRecord, matchWinRate } from '@/lib/analytics';
import { formatDaySpan, groupEvents } from '@/lib/events';
import { listAllMatches } from '@/lib/repo';

/** Every tournament, league night or event you have logged matches under, one per name and day (casual play per name), most recent first. */
export default function EventsScreen() {
  const router = useRouter();
  const { data: matches, loading } = useFocusedQuery((db) => listAllMatches(db));
  const events = useMemo(() => (matches ? groupEvents(matches) : []), [matches]);
  const unfiled = useMemo(() => (matches ? matches.filter((m) => m.event.trim() === '').length : 0), [matches]);

  return (
    <Screen width="wide">
      <PageHeader
        title="Events"
        subtitle={events.length > 0 ? `${events.length} ${events.length === 1 ? 'event' : 'events'} played` : undefined}
      />
      {loading ? (
        <Loading />
      ) : events.length === 0 ? (
        <EmptyState
          icon="events"
          title="No events yet"
          body="Give a match an event name (FNM, an RCQ, a league night) when you log it and it shows up here, one event per name and day, with your record."
        />
      ) : (
        <>
          <Text muted style={styles.caption}>
            Most recent first{unfiled > 0 ? ` · ${unfiled} ${unfiled === 1 ? 'match' : 'matches'} logged without an event` : ''}
          </Text>
          <Grid min={320}>
            {events.map((e) => (
              <ListItem
                key={e.key}
                title={e.label}
                subtitle={e.date === null ? `${formatDaySpan(e.first, e.last)} · ${e.decks.join(', ')}` : e.decks.join(', ')}
                right={
                  <View style={styles.right}>
                    <Text style={styles.rate}>{formatRate(matchWinRate(e.record))}</Text>
                    <Text muted style={styles.record}>
                      {formatRecord(e.record)}
                    </Text>
                  </View>
                }
                onPress={() =>
                  router.push({ pathname: '/event/[name]', params: e.date === null ? { name: e.name } : { name: e.name, date: e.date } })
                }
              />
            ))}
          </Grid>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 13 },
  right: { alignItems: 'flex-end' },
  rate: { fontSize: 16, fontWeight: '700' },
  record: { fontSize: 12 },
});
