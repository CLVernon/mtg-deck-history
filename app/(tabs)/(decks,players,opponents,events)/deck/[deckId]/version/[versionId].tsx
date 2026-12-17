import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { DeckListStats, DeckListView } from '@/components/DeckListView';
import { RecordTiles } from '@/components/Stats';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Chip, ChipRow, EmptyState, IconButton, ListItem, Loading, Screen, SectionTitle, Split } from '@/components/ui';
import { useCardData } from '@/hooks/useCardData';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { formatRecord, summarize } from '@/lib/analytics';
import { decklistFileName, formatDecklist, registrationSheetUrl } from '@/lib/decklistExport';
import { copyText, saveTextFile } from '@/lib/files';
import { countCards, deckLinkLabel, parseDecklist } from '@/lib/links';
import { notifyAsync } from '@/lib/confirm';
import { getDeck, getVersion, listGuideEntries, listMatchesForDeck } from '@/lib/repo';
import { unplannedMatchups } from '@/lib/sideboarding';
import { versionName, versionTitle } from '@/lib/versions';

export default function VersionScreen() {
  const { deckId, versionId } = useLocalSearchParams<{ deckId: string; versionId: string }>();
  const id = Number(deckId);
  const vid = Number(versionId);
  const router = useRouter();
  const theme = useTheme();
  const [view, setView] = useState<'visual' | 'text'>('visual');
  const [fileStatus, setFileStatus] = useState<string | null>(null);
  const { data, loading } = useFocusedQuery(
    async (db) => {
      const [deck, version, guide, matches] = await Promise.all([
        getDeck(db, id),
        getVersion(db, vid),
        listGuideEntries(db, vid),
        listMatchesForDeck(db, id, vid),
      ]);
      return { deck, version, guide, matches };
    },
    [id, vid]
  );
  const record = useMemo(() => summarize(data?.matches ?? []), [data]);
  const parsed = useMemo(() => parseDecklist(data?.version?.decklist ?? ''), [data]);
  const cardNames = useMemo(() => [...parsed.main, ...parsed.sideboard].map((c) => c.name), [parsed]);
  const cards = useCardData(cardNames);
  const unplanned = useMemo(() => unplannedMatchups(data?.matches ?? [], data?.guide ?? []), [data]);

  if (loading || !data) return <Loading />;
  const { deck, version, guide, matches } = data;
  if (!version) return <EmptyState title="Version not found" />;

  const title = versionTitle(version);
  const listText = formatDecklist(parsed);
  const copyList = async () => {
    const done = await copyText(listText, title);
    if (done && Platform.OS === 'web') await notifyAsync('Copied', 'The deck list is on the clipboard, ready to paste into Arena, MTGO or a deck site.');
  };
  const saveList = async () => {
    try {
      setFileStatus(await saveTextFile(decklistFileName(deck?.name ?? 'Deck', versionName(version)), listText, 'text/plain', 'Save or send deck list'));
    } catch (e) {
      setFileStatus(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Screen width="wide">
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <IconButton
              icon="edit"
              label="Edit version"
              onPress={() =>
                router.push({ pathname: '/deck/[deckId]/version/[versionId]/edit', params: { deckId: id, versionId: vid } })
              }
            />
          ),
        }}
      />
      <Split
        main={
          <>
      <Card>
        <Text muted style={styles.meta}>
          Created {version.created_at.slice(0, 10)}
        </Text>
        {version.notes ? <Text>{version.notes}</Text> : null}
        {version.decklist ? <DeckListStats list={parsed} data={cards.data} loading={cards.loading} format={deck?.format ?? ''} /> : null}
        {version.moxfield_url ? (
          <Button
            title={deckLinkLabel(version.moxfield_url)}
            variant="secondary"
            icon="openLink"
            onPress={() => WebBrowser.openBrowserAsync(version.moxfield_url)}
          />
        ) : version.decklist.trim() === '' ? (
          <Text muted style={styles.meta}>
            No deck list yet. Edit the version to add one, or a link to it on a deck site.
          </Text>
        ) : null}
      </Card>

      {version.decklist ? (
        <>
          <SectionTitle
            action={
              <ChipRow>
                <Chip label="Visual" selected={view === 'visual'} onPress={() => setView('visual')} />
                <Chip label="Text" selected={view === 'text'} onPress={() => setView('text')} />
              </ChipRow>
            }>
            Deck list · {countCards(parsed.main)} + {countCards(parsed.sideboard)}
          </SectionTitle>
          <Card>
            {view === 'visual' ? (
              <DeckListView list={parsed} data={cards.data} />
            ) : (
              <Text style={[styles.decklist, { backgroundColor: theme.cardMuted }]} selectable>
                {version.decklist}
              </Text>
            )}
            <View style={styles.tools}>
              <Button title="Copy list" variant="secondary" icon="copy" onPress={() => void copyList()} />
              <Button title={Platform.OS === 'web' ? 'Download .txt' : 'Share .txt'} variant="secondary" icon="download" onPress={() => void saveList()} />
              <Button
                title="Registration sheet"
                variant="secondary"
                icon="openLink"
                onPress={() => WebBrowser.openBrowserAsync(registrationSheetUrl(parsed))}
              />
            </View>
            {fileStatus ? (
              <Text muted style={styles.meta}>
                {fileStatus}
              </Text>
            ) : null}
          </Card>
        </>
      ) : null}

      {matches.length > 0 ? (
        <>
          <RecordTiles record={record} />
          <Button
            title="Analytics for this version"
            variant="secondary"
            icon="analytics"
            onPress={() => router.push({ pathname: '/deck/[deckId]/analytics', params: { deckId: id, version: vid } })}
          />
        </>
      ) : (
        <Text muted style={styles.meta}>
          No matches logged with this version yet.
        </Text>
      )}

          </>
        }
        side={
          <>
      <SectionTitle
        action={
          <Button
            title="Add matchup"
            variant="ghost"
            onPress={() =>
              router.push({ pathname: '/deck/[deckId]/version/[versionId]/guide/new', params: { deckId: id, versionId: vid } })
            }
          />
        }>
        Sideboard guide
      </SectionTitle>
      {guide.length === 0 ? (
        <EmptyState
          title="No sideboard plans yet"
          body="Add a plan per opponent deck. It shows up automatically when you log a match against that deck."
        />
      ) : (
        <View style={styles.list}>
          {guide.map((g) => (
            <ListItem
              key={g.id}
              title={g.opponent_deck}
              subtitle={[g.cards_in, g.cards_out].filter((s) => s.trim() !== '').join('\n') || g.notes || 'No cards listed'}
              right={
                <IconButton
                  icon="copy"
                  label={`Duplicate plan for ${g.opponent_deck}`}
                  onPress={() =>
                    router.push({
                      pathname: '/deck/[deckId]/version/[versionId]/guide/new',
                      params: { deckId: id, versionId: vid, copyFrom: g.id },
                    })
                  }
                />
              }
              onPress={() =>
                router.push({
                  pathname: '/deck/[deckId]/version/[versionId]/guide/[entryId]',
                  params: { deckId: id, versionId: vid, entryId: g.id },
                })
              }
            />
          ))}
        </View>
      )}
      {unplanned.length > 0 ? (
        <>
          <SectionTitle>Played without a plan</SectionTitle>
          <Text muted style={styles.meta}>
            Decks this version has faced that have no plan yet. Tap one to write it.
          </Text>
          <View style={styles.list}>
            {unplanned.map((g) => (
              <ListItem
                key={g.key}
                title={g.label}
                subtitle={`${g.record.matches} ${g.record.matches === 1 ? 'match' : 'matches'} · ${formatRecord(g.record)}`}
                onPress={() =>
                  router.push({
                    pathname: '/deck/[deckId]/version/[versionId]/guide/new',
                    params: { deckId: id, versionId: vid, opponentDeck: g.label },
                  })
                }
              />
            ))}
          </View>
        </>
      ) : null}
          </>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { fontSize: 13 },
  decklist: { fontFamily: 'SpaceMono', fontSize: 13, padding: 12, borderRadius: 10 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { gap: 10 },
});
