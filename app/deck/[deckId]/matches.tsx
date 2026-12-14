import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { Text } from '@/components/Themed';
import { Button, Chip, ChipRow, EmptyState, Field, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRecord, summarize, type Outcome } from '@/lib/analytics';
import { distinctValues, emptyFilters, filterMatches, hasActiveFilters, type MatchFilters } from '@/lib/matchFilter';
import { getDeck, listMatchesForDeck, listVersions } from '@/lib/repo';
import { versionName } from '@/lib/versions';

const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: 'W', label: 'Wins' },
  { value: 'L', label: 'Losses' },
  { value: 'D', label: 'Draws' },
];

export default function DeckMatchesScreen() {
  const { deckId, version } = useLocalSearchParams<{ deckId: string; version?: string }>();
  const id = Number(deckId);
  const [filters, setFilters] = useState<MatchFilters>(() => ({
    ...emptyFilters(),
    versionId: version ? Number(version) : null,
  }));
  const set = (patch: Partial<MatchFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const { data, loading } = useFocusedQuery(
    async (db) => {
      const [deck, versions, matches] = await Promise.all([getDeck(db, id), listVersions(db, id), listMatchesForDeck(db, id)]);
      return { deck, versions, matches };
    },
    [id]
  );
  const filtered = useMemo(() => (data ? filterMatches(data.matches, filters) : []), [data, filters]);
  const record = useMemo(() => summarize(filtered), [filtered]);
  const events = useMemo(() => (data ? distinctValues(data.matches, 'event') : []), [data]);
  const opponentDecks = useMemo(() => (data ? distinctValues(data.matches, 'opponent_deck') : []), [data]);

  if (loading || !data) return <Loading />;
  const active = hasActiveFilters(filters);
  const toggle = <K extends keyof MatchFilters>(key: K, value: MatchFilters[K]) =>
    set({ [key]: filters[key] === value ? null : value } as Partial<MatchFilters>);

  return (
    <Screen>
      <Stack.Screen options={{ title: `${data.deck?.name ?? 'Deck'} matches` }} />
      <Field
        label="Search"
        value={filters.query}
        onChangeText={(query) => set({ query })}
        placeholder="Opponent, deck, event, notes, sideboarding…"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      <FilterRow label="Version">
        <Chip label="All" selected={filters.versionId === null} onPress={() => set({ versionId: null })} />
        {data.versions.map((v) => (
          <Chip key={v.id} label={versionName(v)} selected={filters.versionId === v.id} onPress={() => toggle('versionId', v.id)} />
        ))}
      </FilterRow>
      <FilterRow label="Result">
        <Chip label="All" selected={filters.outcome === null} onPress={() => set({ outcome: null })} />
        {OUTCOMES.map((o) => (
          <Chip key={o.value} label={o.label} selected={filters.outcome === o.value} onPress={() => toggle('outcome', o.value)} />
        ))}
      </FilterRow>
      <FilterRow label="Game 1">
        <Chip label="Any" selected={filters.playDraw === null} onPress={() => set({ playDraw: null })} />
        <Chip label="On the play" selected={filters.playDraw === 'play'} onPress={() => toggle('playDraw', 'play')} />
        <Chip label="On the draw" selected={filters.playDraw === 'draw'} onPress={() => toggle('playDraw', 'draw')} />
      </FilterRow>
      {events.length > 1 ? (
        <FilterRow label="Event">
          {events.map((e) => (
            <Chip key={e} label={e} selected={filters.event === e} onPress={() => toggle('event', e)} />
          ))}
        </FilterRow>
      ) : null}
      {opponentDecks.length > 1 ? (
        <FilterRow label="Opponent deck">
          {opponentDecks.map((d) => (
            <Chip key={d} label={d} selected={filters.opponentDeck === d} onPress={() => toggle('opponentDeck', d)} />
          ))}
        </FilterRow>
      ) : null}
      <View style={styles.summary}>
        <Text muted style={styles.caption}>
          {active ? `${filtered.length} of ${data.matches.length}` : filtered.length} {data.matches.length === 1 ? 'match' : 'matches'} · {formatRecord(record)}
        </Text>
        {active ? <Button title="Clear filters" variant="ghost" onPress={() => setFilters(emptyFilters())} /> : null}
      </View>
      {filtered.length === 0 ? (
        <EmptyState title={active ? 'No matches fit these filters' : 'No matches'} body={active ? 'Try clearing a filter or the search.' : undefined} />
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

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.filterRow}>
      <Text muted style={styles.filterLabel}>
        {label}
      </Text>
      <ChipRow>{children}</ChipRow>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  caption: { fontSize: 13 },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  filterRow: { gap: 4 },
  filterLabel: { fontSize: 12, fontWeight: '500' },
});
