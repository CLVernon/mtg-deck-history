import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, StyleSheet, Switch, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field, Loading, Screen, SectionTitle } from '@/components/ui';
import { REPO_URL } from '@/constants/app';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { exportBackup, importBackup, summarizeBackup } from '@/lib/backup';
import { emitChange } from '@/lib/changes';
import { backupToRows, CloudClient, emptyCloudMeta, normalizeWorkerUrl, rowsToBackup, type CloudSyncConfig } from '@/lib/cloudSync';
import { confirmAsync } from '@/lib/confirm';
import { pokeSyncController, requestSyncNow, useSyncStatus } from '@/lib/syncManager';
import { describeOutcome, formatWhen } from '@/lib/syncStatus';
import {
  clearCloudSyncConfig,
  loadCloudMeta,
  loadCloudSyncConfig,
  loadInstallId,
  loadSyncConfig,
  markCloudResync,
  saveCloudMeta,
  saveCloudSyncConfig,
} from '@/lib/syncStore';

const SETUP_URL = `${REPO_URL}#using-it-on-several-devices`;

export default function CloudSyncScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const router = useRouter();
  const sync = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, reload } = useFocusedQuery(async () => {
    const [config, meta, github] = await Promise.all([loadCloudSyncConfig(), loadCloudMeta(), loadSyncConfig()]);
    return { config, meta, githubConnected: github !== null };
  });

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (result) setMessage(result);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Loading />;
  const { config, meta } = data;

  if (!config) {
    return (
      <Screen width="narrow">
        <SetupForm
          busy={busy}
          error={error}
          onConnect={(cfg) =>
            run(async () => {
              if (data.githubConnected) {
                const ok = await confirmAsync(
                  'Switch from GitHub sync?',
                  'Only one sync method can be on at a time. GitHub sync is turned off on this device; nothing on GitHub is deleted.',
                  'Switch'
                );
                if (!ok) return null;
              }
              const health = await new CloudClient(cfg).health();
              await saveCloudSyncConfig(cfg);
              await saveCloudMeta({ ...emptyCloudMeta });
              pokeSyncController();
              return health.rows > 0
                ? `Connected. The server already holds ${health.rows} rows; merging them with this device now.`
                : 'Connected. First sync is running.';
            })
          }
          onOther={() => router.replace('/sync')}
        />
      </Screen>
    );
  }

  const syncNow = () =>
    run(async () => {
      const outcome = await requestSyncNow();
      return outcome ? describeOutcome(outcome) : null;
    });

  const setAutoSync = (value: boolean) =>
    run(async () => {
      await saveCloudSyncConfig({ ...config, autoSync: value });
      if (value) pokeSyncController();
      return null;
    });

  const resendAll = () =>
    run(async () => {
      await markCloudResync();
      const outcome = await requestSyncNow();
      return outcome ? `Sent every row. ${describeOutcome(outcome)}` : null;
    });

  const replaceRemote = () =>
    run(async () => {
      const ok = await confirmAsync(
        'Replace the cloud copy?',
        'Everything on the server is replaced with this device’s data, ignoring anything there that this device has not merged. Other devices pick up the result on their next sync.',
        'Replace'
      );
      if (!ok) return null;
      const [local, installId] = await Promise.all([exportBackup(db), loadInstallId()]);
      const now = new Date().toISOString();
      const result = await new CloudClient(config).replace(installId, backupToRows(local));
      await saveCloudMeta({ cursor: result.seq, pushedUpTo: now, fullPush: false, lastSyncedAt: now });
      const summary = summarizeBackup(local);
      return `Replaced the cloud copy with ${summary.matches} matches from this device.`;
    });

  const replaceLocal = () =>
    run(async () => {
      const snapshot = await new CloudClient(config).snapshot();
      const backup = rowsToBackup(snapshot.rows);
      const summary = summarizeBackup(backup);
      const ok = await confirmAsync(
        'Replace this device’s data?',
        `Everything on this device is replaced by the cloud copy: ${summary.decks} decks, ${summary.matches} matches. Changes made here that were never synced are lost.`,
        'Replace'
      );
      if (!ok) return null;
      await importBackup(db, backup);
      emitChange('replaced');
      const now = new Date().toISOString();
      await saveCloudMeta({ cursor: snapshot.seq, pushedUpTo: now, fullPush: false, lastSyncedAt: now });
      return 'Replaced this device’s data with the cloud copy.';
    });

  const disconnect = () =>
    run(async () => {
      const ok = await confirmAsync('Disconnect?', 'The sync token is removed from this device. Nothing on the server is deleted.', 'Disconnect');
      if (!ok) return null;
      await clearCloudSyncConfig();
      return 'Disconnected.';
    });

  const statusLine =
    sync.state === 'syncing'
      ? 'Syncing…'
      : sync.state === 'error'
        ? `Last sync failed (retrying automatically): ${sync.lastError}`
        : sync.state === 'offline'
          ? sync.dirty
            ? 'Offline. Changes are queued and sync as soon as you are back online.'
            : 'Offline. Will sync when you are back online.'
          : sync.dirty
            ? 'Changes on this device are waiting to sync.'
            : meta.lastSyncedAt
              ? 'In sync.'
              : 'Not synced yet.';

  return (
    <Screen width="narrow">
      <Card>
        <Text style={styles.title}>Cloudflare sync</Text>
        <Text muted style={styles.meta} numberOfLines={1}>
          {config.url.replace(/^https?:\/\//, '')}
        </Text>
        <Text style={[styles.status, sync.state === 'error' && { color: theme.bad }]}>{statusLine}</Text>
        <Text muted style={styles.meta}>
          {meta.lastSyncedAt ? `Last synced ${formatWhen(meta.lastSyncedAt)}` : 'Never synced'}
          {sync.lastOutcome && sync.state !== 'error' ? ` · ${describeOutcome(sync.lastOutcome)}` : ''}
        </Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>Sync automatically</Text>
            <Text muted style={styles.meta}>
              A few seconds after each change, and whenever the app is opened.
            </Text>
          </View>
          <Switch value={config.autoSync} onValueChange={setAutoSync} disabled={busy} trackColor={{ true: theme.tint }} />
        </View>
        <Button title="Sync now" icon="sync" onPress={syncNow} disabled={busy || sync.state === 'syncing'} />
      </Card>

      {message ? (
        <View style={[styles.notice, { backgroundColor: theme.goodSoft }]}>
          <Text style={{ color: theme.good }}>{message}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={[styles.notice, { backgroundColor: theme.badSoft }]}>
          <Text style={{ color: theme.bad }}>{error}</Text>
        </View>
      ) : null}

      <SectionTitle>How it works</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Each device sends only the rows it changed and fetches only what other devices wrote since its last sync.
          Edits are matched row by row: the most recent edit of a deck, version, sideboard plan or match wins, deletions
          carry across, and matches logged on two devices at once are both kept.
        </Text>
      </Card>

      <SectionTitle>If something goes wrong</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Re-sending is safe and keeps merging. The two replace buttons skip the merge and copy one side over the other.
        </Text>
        <Button title="Re-send everything from this device" variant="secondary" onPress={resendAll} disabled={busy} />
        <Button title="Replace the cloud with this device" variant="secondary" onPress={replaceRemote} disabled={busy} />
        <Button title="Replace this device with the cloud" variant="secondary" onPress={replaceLocal} disabled={busy} />
      </Card>

      <Button title="Disconnect" variant="danger" onPress={disconnect} disabled={busy} />
    </Screen>
  );
}

function SetupForm({
  busy,
  error,
  onConnect,
  onOther,
}: {
  busy: boolean;
  error: string | null;
  onConnect: (config: CloudSyncConfig) => void;
  onOther: () => void;
}) {
  const theme = useTheme();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [urlError, setUrlError] = useState<string | undefined>();
  const [tokenError, setTokenError] = useState<string | undefined>();

  const connect = () => {
    const normalized = normalizeWorkerUrl(url);
    if (!normalized) {
      setUrlError('Enter the Worker address, e.g. mtg-deck-history-sync.you.workers.dev');
      return;
    }
    if (token.trim() === '') {
      setTokenError('Paste the sync token you set on the Worker.');
      return;
    }
    onConnect({ url: normalized, token: token.trim(), autoSync: true });
  };

  return (
    <>
      <Text muted>
        Your own sync server on Cloudflare’s free tier. Deploy it once from the project’s worker folder, then connect
        every device with its address and the sync token.
      </Text>
      <Card>
        <Text style={styles.stepTitle}>1. Deploy the Worker</Text>
        <Text muted style={styles.body}>
          In a checkout of the project, run the commands from the README’s sync section: they create the D1 database,
          set a sync token and deploy the Worker. The last step prints the Worker’s address.
        </Text>
        <Button title="Open the setup guide" variant="secondary" icon="openLink" onPress={() => WebBrowser.openBrowserAsync(SETUP_URL)} />
        <Text style={styles.stepTitle}>2. Connect this device</Text>
        <Text muted style={styles.body}>
          Enter the address and the same token on every device you use.
        </Text>
      </Card>
      <Card>
        <Field
          label="Worker address"
          value={url}
          onChangeText={(v) => {
            setUrl(v);
            setUrlError(undefined);
          }}
          placeholder="mtg-deck-history-sync.you.workers.dev"
          error={urlError}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Field
          label="Sync token"
          value={token}
          onChangeText={(v) => {
            setToken(v);
            setTokenError(undefined);
          }}
          placeholder="The SYNC_TOKEN secret"
          error={tokenError}
          hint={
            Platform.OS === 'web'
              ? 'Stored in this browser’s local storage.'
              : 'Stored in the device keychain. It never leaves this device except to call your Worker.'
          }
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button title="Connect" onPress={connect} disabled={busy} />
        {error ? (
          <View style={[styles.notice, { backgroundColor: theme.badSoft }]}>
            <Text style={{ color: theme.bad }}>{error}</Text>
          </View>
        ) : null}
      </Card>
      <Button title="Use a different sync method" variant="ghost" onPress={onOther} />
    </>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700' },
  meta: { fontSize: 13 },
  status: { fontSize: 15, marginTop: 4 },
  body: { fontSize: 14 },
  stepTitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  switchLabel: { fontSize: 15, fontWeight: '500' },
  notice: { borderRadius: 10, padding: 12 },
});
