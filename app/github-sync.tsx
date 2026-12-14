import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, StyleSheet, Switch, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { backupContentHash, exportBackup, importBackup, parseBackup, summarizeBackup } from '@/lib/backup';
import { emitChange } from '@/lib/changes';
import { confirmAsync } from '@/lib/confirm';
import { DEFAULT_BRANCH, DEFAULT_PATH, GitHubClient, normalizePath, parseRepoSlug, pushCommitMessage, type GitHubSyncConfig } from '@/lib/githubSync';
import { deviceLabelFor, pokeSyncController, requestSyncNow, useSyncStatus } from '@/lib/syncManager';
import { describeOutcome, formatWhen } from '@/lib/syncStatus';
import { clearSyncConfig, loadCloudSyncConfig, loadSyncConfig, loadSyncMeta, saveSyncConfig, saveSyncMeta } from '@/lib/syncStore';

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

export default function GitHubSyncScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const router = useRouter();
  const sync = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, reload } = useFocusedQuery(async () => {
    const [config, meta, cloud] = await Promise.all([loadSyncConfig(), loadSyncMeta(), loadCloudSyncConfig()]);
    return { config, meta, cloudConnected: cloud !== null };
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
          onOther={() => router.replace('/sync')}
          onConnect={(cfg) =>
            run(async () => {
              if (data.cloudConnected) {
                const ok = await confirmAsync(
                  'Switch from your account?',
                  'Only one sync method can be on at a time. This device signs out of its Deck History account; nothing in the account is deleted.',
                  'Switch'
                );
                if (!ok) return null;
              }
              const repo = await new GitHubClient(cfg).getRepo();
              if (!repo.isPrivate) {
                const ok = await confirmAsync(
                  'Repository is public',
                  `${repo.fullName} is public, so your match notes and opponent names would be visible to anyone. Use it anyway?`,
                  'Use anyway'
                );
                if (!ok) return null;
              }
              await saveSyncConfig({ ...cfg, repo: repo.fullName });
              pokeSyncController();
              return `Connected to ${repo.fullName}. First sync is running.`;
            })
          }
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
      await saveSyncConfig({ ...config, autoSync: value });
      if (value) pokeSyncController();
      return null;
    });

  const replaceRemote = () =>
    run(async () => {
      const ok = await confirmAsync(
        'Replace GitHub’s copy?',
        'The file on GitHub is overwritten with this device’s data, ignoring anything on GitHub that this device has not merged.',
        'Replace'
      );
      if (!ok) return null;
      const client = new GitHubClient(config);
      const [local, remote] = await Promise.all([exportBackup(db), client.getFile()]);
      const summary = summarizeBackup(local);
      const result = await client.putFile(
        JSON.stringify(local, null, 2),
        remote?.sha ?? null,
        pushCommitMessage(summary, deviceLabelFor(Platform.OS, Constants.deviceName))
      );
      await saveSyncMeta({ lastSyncedSha: result.sha, lastSyncedHash: backupContentHash(local), lastSyncedAt: new Date().toISOString() });
      return `Replaced GitHub’s copy with ${summary.matches} matches from this device.`;
    });

  const replaceLocal = () =>
    run(async () => {
      const client = new GitHubClient(config);
      const remote = await client.getFile();
      if (!remote) throw new Error('There is no file on GitHub yet.');
      const backup = parseBackup(remote.text);
      const summary = summarizeBackup(backup);
      const ok = await confirmAsync(
        'Replace this device’s data?',
        `Everything on this device is replaced by GitHub’s copy: ${summary.decks} decks, ${summary.matches} matches. Changes made here that were never synced are lost.`,
        'Replace'
      );
      if (!ok) return null;
      await importBackup(db, backup);
      emitChange('replaced');
      await saveSyncMeta({ lastSyncedSha: remote.sha, lastSyncedHash: backupContentHash(backup), lastSyncedAt: new Date().toISOString() });
      return `Replaced this device’s data with GitHub’s copy.`;
    });

  const disconnect = () =>
    run(async () => {
      const ok = await confirmAsync('Disconnect GitHub?', 'The token is removed from this device. Nothing on GitHub is deleted.', 'Disconnect');
      if (!ok) return null;
      await clearSyncConfig();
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
        <Text style={styles.repo}>{config.repo}</Text>
        <Text muted style={styles.meta}>
          {config.path} on {config.branch}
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
          Every device pushes its changes to one file in the repository and merges in what the others pushed. Edits are
          matched row by row: the most recent edit of a deck, version, sideboard plan or match wins, deletions carry
          across, and matches logged on two devices at once are both kept. Each push is one commit, so the repository
          history is also a log of your data.
        </Text>
      </Card>

      <SectionTitle>If something goes wrong</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          These skip the merge and copy one side over the other.
        </Text>
        <Button title="Replace GitHub with this device" variant="secondary" onPress={replaceRemote} disabled={busy} />
        <Button title="Replace this device with GitHub" variant="secondary" onPress={replaceLocal} disabled={busy} />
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
  onConnect: (config: GitHubSyncConfig) => void;
  onOther: () => void;
}) {
  const theme = useTheme();
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState(DEFAULT_BRANCH);
  const [path, setPath] = useState(DEFAULT_PATH);
  const [token, setToken] = useState('');
  const [repoError, setRepoError] = useState<string | undefined>();
  const [tokenError, setTokenError] = useState<string | undefined>();

  const connect = () => {
    const slug = parseRepoSlug(repo);
    if (!slug) {
      setRepoError('Enter the repository as owner/name.');
      return;
    }
    if (token.trim() === '') {
      setTokenError('Paste a personal access token.');
      return;
    }
    onConnect({
      repo: `${slug.owner}/${slug.name}`,
      branch: branch.trim() || DEFAULT_BRANCH,
      path: normalizePath(path),
      token: token.trim(),
      autoSync: true,
    });
  };

  return (
    <>
      <Text muted>
        Keep your data in a private GitHub repository and use the app on any device. You need a repository and a
        fine-grained personal access token that can read and write its contents.
      </Text>
      <Card>
        <Text style={styles.stepTitle}>1. Create a private repository</Text>
        <Text muted style={styles.body}>
          Any name works, for example mtg-deck-history. It must be private unless you are happy for opponents’ names and your
          notes to be public.
        </Text>
        <Text style={styles.stepTitle}>2. Create a token</Text>
        <Text muted style={styles.body}>
          GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens. Limit it to that one
          repository and give it Contents: Read and write. Nothing else.
        </Text>
        <Button title="Open token settings" variant="secondary" icon="openLink" onPress={() => WebBrowser.openBrowserAsync(TOKEN_URL)} />
      </Card>
      <Card>
        <Field
          label="Repository"
          value={repo}
          onChangeText={(v) => {
            setRepo(v);
            setRepoError(undefined);
          }}
          placeholder="owner/mtg-deck-history"
          error={repoError}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field label="Branch" value={branch} onChangeText={setBranch} placeholder={DEFAULT_BRANCH} autoCapitalize="none" autoCorrect={false} />
        <Field label="File path" value={path} onChangeText={setPath} placeholder={DEFAULT_PATH} autoCapitalize="none" autoCorrect={false} />
        <Field
          label="Personal access token"
          value={token}
          onChangeText={(v) => {
            setToken(v);
            setTokenError(undefined);
          }}
          placeholder="github_pat_…"
          error={tokenError}
          hint={
            Platform.OS === 'web'
              ? 'Stored in this browser’s local storage.'
              : 'Stored in the device keychain. It never leaves this device except to call api.github.com.'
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
  repo: { fontSize: 18, fontWeight: '700' },
  meta: { fontSize: 13 },
  status: { fontSize: 15, marginTop: 4 },
  body: { fontSize: 14 },
  stepTitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  switchLabel: { fontSize: 15, fontWeight: '500' },
  notice: { borderRadius: 10, padding: 12 },
});
