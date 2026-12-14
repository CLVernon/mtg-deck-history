import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/MatchRow';
import { RecentForm, RecordTiles } from '@/components/Stats';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, EmptyState, IconButton, ListItem, Loading, Row, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { summarize } from '@/lib/analytics';
import { getDeck, listMatchesForDeck, listVersions } from '@/lib/repo';
import { versionName, versionTitle } from '@/lib/versions';

export default function DeckScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const router = useRouter();
  const theme = useTheme();
  const { data, loading } = useFocusedQuery(
    async (db) => {
      const [deck, versions, matches] = await Promise.all([getDeck(db, id), listVersions(db, id), listMatchesForDeck(db, id)]);
      return { deck, versions, matches };
    },
    [id]
  );
  const record = useMemo(() => summarize(data?.matches ?? []), [data]);
  const latestId = data?.versions[0]?.id;
  const latestRecord = useMemo(() => summarize((data?.matches ?? []).filter((m) => m.version_id === latestId)), [data, latestId]);

  if (loading || !data) return <Loading />;
  const { deck, versions, matches } = data;
  if (!deck) return <EmptyState title="Deck not found" />;

  const hasVersion = versions.length > 0;
  const latest = versions[0];

  return (
    <Screen>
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
      {deck.format || deck.archetype || deck.notes ? (
        <View style={{ gap: 2 }}>
          {deck.format || deck.archetype ? <Text muted>{[deck.format, deck.archetype].filter(Boolean).join(' · ')}</Text> : null}
          {deck.notes ? <Text>{deck.notes}</Text> : null}
        </View>
      ) : null}

      <Row>
        <Button
          title="Log match"
          icon="add"
          onPress={() => router.push({ pathname: '/deck/[deckId]/match/new', params: { deckId: id } })}
          disabled={!hasVersion}
          style={{ flex: 1 }}
        />
        <Button
          title="Analytics"
          variant="secondary"
          icon="analytics"
          onPress={() => router.push({ pathname: '/deck/[deckId]/analytics', params: { deckId: id } })}
          disabled={matches.length === 0}
          style={{ flex: 1 }}
        />
      </Row>

      {matches.length > 0 && hasVersion ? (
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
      ) : null}
      <RecentForm matches={matches} />

      <SectionTitle
        action={
          <Button
            title="New version"
            variant="ghost"
            onPress={() => router.push({ pathname: '/deck/[deckId]/version/new', params: { deckId: id } })}
          />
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
                v.id === latest.id ? 'Current' : null,
                `${v.match_count} ${v.match_count === 1 ? 'match' : 'matches'}`,
                `${v.guide_count} sideboard ${v.guide_count === 1 ? 'plan' : 'plans'}`,
                v.created_at.slice(0, 10),
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() =>
                router.push({ pathname: '/deck/[deckId]/version/[versionId]', params: { deckId: id, versionId: v.id } })
              }
            />
          ))}
        </View>
      )}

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
        Recent matches
      </SectionTitle>
      {matches.length === 0 ? (
        <Text muted style={{ color: theme.textSecondary }}>
          No matches logged yet.
        </Text>
      ) : (
        <View style={styles.list}>
          {matches.slice(0, 5).map((m) => (
            <MatchRow key={m.id} match={m} mode="deck" />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '600' },
});
