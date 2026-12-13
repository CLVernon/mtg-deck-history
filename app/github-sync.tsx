import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { exportBackup, importBackup, parseBackup, summarizeBackup } from '@/lib/backup';
import { confirmAsync } from '@/lib/confirm';
import {
  backupContentHash,
  DEFAULT_BRANCH,
  DEFAULT_PATH,
  GitHubClient,
  normalizePath,
  parseRepoSlug,
  pushCommitMessage,
  type GitHubSyncConfig,
  type RemoteFile,
  type SyncMeta,
} from '@/lib/githubSync';
import { clearSyncConfig, loadSyncConfig, loadSyncMeta, saveSyncConfig, saveSyncMeta } from '@/lib/syncStore';

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

type SyncState = {
  config: GitHubSyncConfig | null;
  meta: SyncMeta;
  localHash: string;
  localSummary: { decks: number; matches: number };
  remote: RemoteFile | null;
  remoteError: string | null;
};

export default function GitHubSyncScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: state, reload } = useFocusedQuery<SyncState>(async (db) => {
    const [config, meta, backup] = await Promise.all([loadSyncConfig(), loadSyncMeta(), exportBackup(db)]);
    const summary = summarizeBackup(backup);
    const base: SyncState = {
      config,
      meta,
      localHash: backupContentHash(backup),
      localSummary: { decks: summary.decks, matches: summary.matches },
      remote: null,
      remoteError: null,
    };
    if (!config) return base;
    try {
      base.remote = await new GitHubClient(config).getFile();
    } catch (e) {
      base.remoteError = e instanceof Error ? e.message : String(e);
    }
    return base;
  });

  const run = useCallback(
    async (work: () => Promise<string | null>) => {
      setBusy(true);
      setError(null);
      setStatus(null);
      try {
        const message = await work();
        if (message) setStatus(message);
        await reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [reload]
  );

  if (!state) return <Loading />;

  if (!state.config) {
    return (
      <Screen>
        <SetupForm
          busy={busy}
          error={error}
          onConnect={(cfg) =>
            run(async () => {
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
              return `Connected to ${repo.fullName}.`;
            })
          }
        />
      </Screen>
    );
  }

  const { config, meta, remote, remoteError, localHash } = state;
  const localChanged = meta.lastSyncedHash !== localHash;
  const remoteChanged = remote !== null && remote.sha !== meta.lastSyncedSha;
  const neverSynced = meta.lastSyncedAt === null;

  const statusLine = remoteError
    ? `Could not reach GitHub: ${remoteError}`
    : neverSynced
      ? remote
        ? 'Not synced yet. GitHub already has a file: pull it to use that data here, or push to replace it.'
        : 'Not synced yet. Push to create the file on GitHub.'
      : localChanged && remoteChanged
        ? 'Both this device and GitHub have changed since the last sync. Pull to take GitHub’s copy, or push to replace it.'
        : localChanged
          ? 'This device has changes that are not on GitHub yet.'
          : remoteChanged
            ? 'GitHub has newer data than this device.'
            : 'In sync.';

  const push = () =>
    run(async () => {
      if (remoteChanged) {
        const ok = await confirmAsync(
          'Replace GitHub’s copy?',
          'GitHub has changes this device has not pulled. Pushing overwrites them with this device’s data.',
          'Push anyway'
        );
        if (!ok) return null;
      }
      const backup = await exportBackup(db);
      const summary = summarizeBackup(backup);
      const client = new GitHubClient(config);
      const latest = remote ?? (await client.getFile());
      const result = await client.putFile(
        JSON.stringify(backup, null, 2),
        latest?.sha ?? null,
        pushCommitMessage(summary, deviceLabel())
      );
      await saveSyncMeta({ lastSyncedSha: result.sha, lastSyncedHash: backupContentHash(backup), lastSyncedAt: new Date().toISOString() });
      return `Pushed ${summary.matches} matches to ${config.repo}.`;
    });

  const pull = () =>
    run(async () => {
      const client = new GitHubClient(config);
      const latest = await client.getFile();
      if (!latest) throw new Error(`No ${config.path} on ${config.repo} (${config.branch}) yet. Push from the device that has your data first.`);
      const backup = parseBackup(latest.text);
      const summary = summarizeBackup(backup);
      const ok = await confirmAsync(
        'Replace this device’s data?',
        `GitHub’s copy has ${summary.decks} decks and ${summary.matches} matches (exported ${summary.exportedAt.slice(0, 10)}).` +
          (localChanged ? '\n\nThis device has changes that were never pushed; they will be lost.' : '') +
          '\n\nEverything on this device will be replaced.',
        'Pull'
      );
      if (!ok) return null;
      await importBackup(db, backup);
      const fresh = await exportBackup(db);
      await saveSyncMeta({ lastSyncedSha: latest.sha, lastSyncedHash: backupContentHash(fresh), lastSyncedAt: new Date().toISOString() });
      return `Pulled ${summary.matches} matches from ${config.repo}.`;
    });

  const disconnect = () =>
    run(async () => {
      const ok = await confirmAsync('Disconnect GitHub?', 'The token is removed from this device. Nothing on GitHub is deleted.', 'Disconnect');
      if (!ok) return null;
      await clearSyncConfig();
      return 'Disconnected.';
    });

  return (
    <Screen>
      <Card>
        <Text style={styles.repo}>{config.repo}</Text>
        <Text muted style={styles.meta}>
          {config.path} on {config.branch}
        </Text>
        <Text style={styles.status}>{statusLine}</Text>
        <Text muted style={styles.meta}>
          {meta.lastSyncedAt ? `Last synced ${formatWhen(meta.lastSyncedAt)}` : 'Never synced'}
          {remote ? ` · GitHub file ${Math.round(remote.size / 1024)} KB` : ''}
        </Text>
      </Card>

      <View style={styles.actions}>
        <Button title="Push to GitHub" icon="share" onPress={push} disabled={busy || !!remoteError} style={{ flex: 1 }} />
        <Button
          title="Pull from GitHub"
          icon="download"
          variant="secondary"
          onPress={pull}
          disabled={busy || !!remoteError || remote === null}
          style={{ flex: 1 }}
        />
      </View>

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

      <SectionTitle>How it works</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Push writes all your data as one JSON file and commits it. Pull replaces this device’s data with that file. Sync is
          manual and whole-file: push from the device you played on before switching, then pull on the other one. The app
          warns before either side would overwrite changes it has not seen.
        </Text>
      </Card>

      <Button title="Disconnect" variant="danger" onPress={disconnect} disabled={busy} />
    </Screen>
  );
}

function SetupForm({
  busy,
  error,
  onConnect,
}: {
  busy: boolean;
  error: string | null;
  onConnect: (config: GitHubSyncConfig) => void;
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
    onConnect({ repo: `${slug.owner}/${slug.name}`, branch: branch.trim() || DEFAULT_BRANCH, path: normalizePath(path), token: token.trim() });
  };

  return (
    <>
      <Text muted>
        Keep your data in a private GitHub repository and pull it onto any device. You need a repository and a fine-grained
        personal access token that can read and write its contents.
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
    </>
  );
}

function deviceLabel(): string {
  const name = Constants.deviceName;
  return name && name.trim() !== '' ? name : Platform.OS;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

const styles = StyleSheet.create({
  repo: { fontSize: 18, fontWeight: '700' },
  meta: { fontSize: 13 },
  status: { fontSize: 15, marginTop: 4 },
  body: { fontSize: 14 },
  stepTitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 8 },
  notice: { borderRadius: 10, padding: 12 },
});
