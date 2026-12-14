import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { backupFileName, exportBackup, importBackup, parseBackup, summarizeBackup, type BackupSummary } from '@/lib/backup';
import { emitChange } from '@/lib/changes';
import { markCloudResync } from '@/lib/syncStore';
import { confirmAsync } from '@/lib/confirm';

export default function BackupScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: current } = useFocusedQuery(async (db) => summarizeBackup(await exportBackup(db)));

  const doExport = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const backup = await exportBackup(db);
      const json = JSON.stringify(backup, null, 2);
      const name = backupFileName(backup.exported_at);
      if (Platform.OS === 'web') {
        downloadOnWeb(name, json);
        setStatus(`Downloaded ${name}.`);
      } else {
        const file = new File(Paths.cache, name);
        await file.write(json);
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save or send backup', UTI: 'public.json' });
          setStatus(`Shared ${name}.`);
        } else {
          setStatus(`Saved to ${file.uri}`);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    setError(null);
    setStatus(null);
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setBusy(true);
    try {
      const text = Platform.OS === 'web' && asset.file ? await asset.file.text() : await new File(asset.uri).text();
      const backup = parseBackup(text);
      const summary = summarizeBackup(backup);
      if (await confirmReplace(summary)) {
        await importBackup(db, backup);
        await markCloudResync();
        emitChange('replaced');
        setStatus(`Imported ${summary.matches} matches across ${summary.decks} decks.`);
        router.replace('/');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmReplace = (summary: BackupSummary) =>
    confirmAsync(
      "Replace this device's data?",
      `The backup holds ${summary.decks} decks, ${summary.versions} versions, ${summary.guideEntries} sideboard plans and ` +
        `${summary.matches} matches (exported ${summary.exportedAt.slice(0, 10)}).\n\n` +
        `Everything currently on this device will be replaced.`,
      'Replace'
    );

  if (!current) return <Loading />;

  return (
    <Screen width="narrow">
      <Text muted>
        Your data lives on this device. To use the app on several devices, sync it with an account, or move a backup
        file by hand.
      </Text>

      <SectionTitle>Sync</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Keep the same data on every device automatically, with a free Deck History account (sign in with a passkey)
          or a private GitHub repository. Recommended if you play on more than one device.
        </Text>
        <Button title="Set up sync" icon="sync" onPress={() => router.push('/sync')} />
      </Card>

      <SectionTitle>On this device</SectionTitle>
      <Card>
        <Text>
          {current.decks} {current.decks === 1 ? 'deck' : 'decks'} · {current.versions} versions · {current.guideEntries}{' '}
          sideboard plans · {current.matches} matches
        </Text>
      </Card>

      <SectionTitle>Export file</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Creates a JSON file with every deck, version, sideboard plan and match. Keep one somewhere safe as a backup too.
        </Text>
        <Button title="Export backup" icon="share" onPress={doExport} disabled={busy} />
      </Card>

      <SectionTitle>Import file</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Choose a backup file made by this app. Importing replaces everything on this device with the file&apos;s contents,
          so export first if this device has matches you want to keep.
        </Text>
        <Button title="Import backup…" icon="download" variant="secondary" onPress={doImport} disabled={busy} />
      </Card>

      {status ? (
        <View style={[styles.notice, { backgroundColor: theme.goodSoft }]}>
          <Text style={{ color: theme.good }}>{status}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={[styles.notice, { backgroundColor: theme.badSoft }]}>
          <Text style={{ color: theme.bad }}>{error}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

function downloadOnWeb(name: string, json: string) {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const styles = StyleSheet.create({
  body: { fontSize: 14 },
  notice: { borderRadius: 10, padding: 12 },
});
