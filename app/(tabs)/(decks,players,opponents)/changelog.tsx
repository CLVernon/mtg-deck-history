import { StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Card, Screen, Tag } from '@/components/ui';
import { APP_VERSION, RELEASES, formatReleaseDate } from '@/lib/changelog';

/** Every release of the app, newest first, with what changed for the user. */
export default function ChangelogScreen() {
  const theme = useTheme();
  return (
    <Screen width="narrow">
      <Text muted style={styles.intro}>
        You are on version {APP_VERSION}. The web app updates itself the next time it is opened with a connection.
      </Text>
      {RELEASES.map((release, i) => (
        <Card key={release.version} style={styles.release}>
          <View style={styles.head}>
            <Text style={styles.version}>Version {release.version}</Text>
            {i === 0 ? <Tag label="Current" color={theme.tint} background={theme.tintSoft} /> : null}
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
