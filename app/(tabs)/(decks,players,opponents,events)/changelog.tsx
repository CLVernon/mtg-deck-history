import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Card, EmptyState, Field, Pager, Screen, Tag } from '@/components/ui';
import { APP_VERSION, RELEASES, formatReleaseDate, searchReleases } from '@/lib/changelog';
import { pageSlice } from '@/lib/paging';

const RELEASES_PER_PAGE = 10;

/** Every release of the app, newest first, with what changed for the user; searchable, ten a page. */
export default function ChangelogScreen() {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const matches = useMemo(() => searchReleases(RELEASES, query), [query]);
  const shown = pageSlice(matches, page, RELEASES_PER_PAGE);
  return (
    <Screen width="narrow">
      <Text muted style={styles.intro}>
        You are on version {APP_VERSION}. The web app updates itself the next time it is opened with a connection.
      </Text>
      <Field
        label="Search"
        value={query}
        onChangeText={(next) => {
          setQuery(next);
          setPage(0);
        }}
        placeholder="e.g. sideboard, 1.30, companion"
        hint={query.trim() === '' ? `${RELEASES.length} releases` : `${matches.length} of ${RELEASES.length} releases mention every word`}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      {shown.length === 0 ? <EmptyState title="No release matches" body="Try fewer or different words." /> : null}
      {shown.map((release) => (
        <Card key={release.version} style={styles.release}>
          <View style={styles.head}>
            <Text style={styles.version}>Version {release.version}</Text>
            {release.version === APP_VERSION ? <Tag label="Current" color={theme.tint} background={theme.tintSoft} /> : null}
          </View>
          <Text muted style={styles.date}>
            {formatReleaseDate(release.date)}
          </Text>
          <Text style={styles.title}>{release.title}</Text>
          {release.notes.map((note) => (
            <View key={note} style={styles.note}>
              <Text muted style={styles.bullet}>
                {'•'}
              </Text>
              <Text style={styles.noteText}>{note}</Text>
            </View>
          ))}
        </Card>
      ))}
      <Pager page={page} total={matches.length} pageSize={RELEASES_PER_PAGE} onChange={setPage} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: 12, lineHeight: 20 },
  release: { marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  version: { fontSize: 18, fontWeight: '700' },
  date: { marginTop: 2, fontSize: 13 },
  title: { marginTop: 8, marginBottom: 6, fontWeight: '600', fontSize: 15 },
  note: { flexDirection: 'row', gap: 8, marginTop: 4 },
  bullet: { lineHeight: 20 },
  noteText: { flex: 1, lineHeight: 20 },
});
