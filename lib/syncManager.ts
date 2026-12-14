import type { SQLiteDatabase } from 'expo-sqlite';
import { useSyncExternalStore } from 'react';

import { backupContentHash, exportBackup, importBackup, parseBackup, summarizeBackup } from './backup';
import { emitChange, subscribeChanges } from './changes';
import { changedSince, CloudClient, CloudError, rowsToBackup, type CloudSyncConfig, type SyncRow } from './cloudSync';
import { GitHubClient, GitHubError, planSync, pushCommitMessage, retryDelayFor, type GitHubSyncConfig } from './githubSync';
import { mergeBackups } from './merge';
import { isNetworkError } from './network';
import { loadActiveSync, loadCloudMeta, loadInstallId, loadLastSyncedAt, loadSyncMeta, saveCloudMeta, saveSyncMeta } from './syncStore';

/**
 * Runs the GitHub sync and exposes its state to the UI. One sync at a time;
 * a change that arrives mid-sync queues another run. Auto sync is triggered
 * by local writes (debounced), by the app coming to the foreground, and at
 * launch.
 */

export type SyncOutcome =
  | { kind: 'nothing' }
  | { kind: 'pushed'; matches: number }
  | { kind: 'merged'; added: number; updated: number; deleted: number; pushed: boolean };

export type SyncStatus = {
  /**
   * 'off' when no repository is connected or auto sync is disabled.
   * 'offline' when the last attempt could not reach GitHub; it retries as
   * soon as the device is back online.
   */
  state: 'off' | 'idle' | 'syncing' | 'offline' | 'error';
  lastOutcome: SyncOutcome | null;
  lastError: string | null;
  lastRunAt: string | null;
  /** When this device last completed a sync, from the saved sync state; survives restarts. */
  lastSyncedAt: string | null;
  /** A local change happened since the last successful sync. */
  dirty: boolean;
};

let status: SyncStatus = { state: 'off', lastOutcome: null, lastError: null, lastRunAt: null, lastSyncedAt: null, dirty: false };
const listeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  for (const l of [...listeners]) l();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => status,
    () => status
  );
}

export function getSyncStatus(): SyncStatus {
  return status;
}

/** GitHub could not be reached; `pendingChanges` says whether local data differs from the last sync. */
export class OfflineError extends Error {
  pendingChanges: boolean;
  constructor(pendingChanges: boolean, cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Offline');
    this.name = 'OfflineError';
    this.pendingChanges = pendingChanges;
  }
}

export function deviceLabelFor(platform: string, deviceName?: string | null): string {
  return deviceName && deviceName.trim() !== '' ? deviceName : platform;
}

/**
 * One full sync against the configured repository: read the remote file,
 * push if only we changed, merge both ways if the remote moved. Retries once
 * when GitHub rejects a write because the file changed underneath us.
 */
export async function syncNow(db: SQLiteDatabase, config: GitHubSyncConfig, deviceLabel: string): Promise<SyncOutcome> {
  const client = new GitHubClient(config);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Give GitHub a moment to settle before re-reading after a refused write.
    if (attempt > 0) await sleep(RETRY_DELAY_MS * attempt);
    try {
      const [meta, local] = await Promise.all([loadSyncMeta(), exportBackup(db)]);
      const localHash = backupContentHash(local);
      let remote: Awaited<ReturnType<GitHubClient['getFile']>>;
      try {
        remote = await client.getFile();
      } catch (e) {
        if (isNetworkError(e)) throw new OfflineError(localHash !== meta.lastSyncedHash, e);
        throw e;
      }
      const plan = planSync({
        remoteSha: remote?.sha ?? null,
        lastSyncedSha: meta.lastSyncedSha,
        localHash,
        lastSyncedHash: meta.lastSyncedHash,
      });

      if (plan === 'nothing') return { kind: 'nothing' };

      if (plan === 'push') {
        const summary = summarizeBackup(local);
        const result = await client.putFile(JSON.stringify(local, null, 2), remote?.sha ?? null, pushCommitMessage(summary, deviceLabel));
        await saveSyncMeta({ lastSyncedSha: result.sha, lastSyncedHash: localHash, lastSyncedAt: new Date().toISOString() });
        return { kind: 'pushed', matches: summary.matches };
      }

      // merge
      const parsed = parseBackup(remote!.text);
      const result = mergeBackups(local, parsed);
      if (result.localChanged) {
        await importBackup(db, result.merged);
        emitChange('replaced');
      }
      let sha = remote!.sha;
      if (result.remoteChanged) {
        const summary = summarizeBackup(result.merged);
        sha = (await client.putFile(JSON.stringify(result.merged, null, 2), remote!.sha, pushCommitMessage(summary, deviceLabel))).sha;
      }
      await saveSyncMeta({ lastSyncedSha: sha, lastSyncedHash: backupContentHash(result.merged), lastSyncedAt: new Date().toISOString() });
      return { kind: 'merged', added: result.added, updated: result.updated, deleted: result.deleted, pushed: result.remoteChanged };
    } catch (e) {
      lastError = e;
      const retryable = e instanceof GitHubError && (e.status === 409 || e.status === 422 || e.status >= 500);
      if (!retryable) throw e;
    }
  }
  throw lastError;
}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1500;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * One sync against the shared Cloudflare Worker, in a single request: send
 * the rows this device changed since its last push and receive what other
 * devices wrote since this device's cursor, then merge that in. Retries
 * when the Worker returns 5xx.
 */
export async function cloudSyncNow(db: SQLiteDatabase, config: CloudSyncConfig, installId: string): Promise<SyncOutcome> {
  const client = new CloudClient(config);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAY_MS * attempt);
    try {
      // Anything written from here on carries a later stamp and is pushed next time.
      const started = new Date().toISOString();
      const [meta, local] = await Promise.all([loadCloudMeta(), exportBackup(db)]);
      const toPush = changedSince(local, meta.fullPush ? null : meta.pushedUpTo);

      const pulled: SyncRow[] = [];
      let cursor = meta.cursor;
      try {
        let push = toPush;
        for (let more = true; more; ) {
          const page = await client.sync({ device: installId, cursor, push });
          pulled.push(...page.rows);
          cursor = page.next;
          more = page.more;
          push = [];
        }
      } catch (e) {
        if (isNetworkError(e)) throw new OfflineError(toPush.length > 0, e);
        throw e;
      }

      let added = 0;
      let updated = 0;
      let deleted = 0;
      if (pulled.length > 0) {
        const result = mergeBackups(local, rowsToBackup(pulled));
        added = result.added;
        updated = result.updated;
        deleted = result.deleted;
        if (result.localChanged) {
          await importBackup(db, result.merged);
          emitChange('replaced');
        }
      }
      await saveCloudMeta({ cursor, pushedUpTo: started, fullPush: false, lastSyncedAt: new Date().toISOString() });

      if (pulled.length === 0 && toPush.length === 0) return { kind: 'nothing' };
      if (pulled.length === 0) return { kind: 'pushed', matches: toPush.filter((r) => r.kind === 'match' && r.deleted === 0).length };
      return { kind: 'merged', added, updated, deleted, pushed: toPush.length > 0 };
    } catch (e) {
      lastError = e;
      const retryable = e instanceof CloudError && e.status >= 500;
      if (!retryable) throw e;
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// Background scheduling
// ---------------------------------------------------------------------------

// Each run is one request to the sync server, so edits made within a few
// seconds travel together and a quick app switch does not re-pull.
const DEBOUNCE_MS = 5000;
const FOREGROUND_THROTTLE_MS = 60_000;

type Controller = {
  /** Sync right away (manual "Sync now"); runs even when auto sync is off. */
  runNow: () => Promise<SyncOutcome | null>;
  /** App came to the foreground: sync, throttled. */
  onForeground: () => void;
  /** Connectivity came back: sync now if anything failed or is waiting. */
  onOnline: () => void;
  stop: () => void;
};

export function startSyncController(db: SQLiteDatabase, deviceLabel: string): Controller {
  let running = false;
  let queued = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let lastForegroundRun = 0;
  let stopped = false;

  const clearRetry = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
  };
  const scheduleRetry = () => {
    clearRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void run(false);
    }, retryDelayFor(failures));
  };

  const run = async (force: boolean): Promise<SyncOutcome | null> => {
    if (stopped) return null;
    if (running) {
      queued = true;
      return null;
    }
    const active = await loadActiveSync();
    if (!active) {
      setStatus({ state: 'off' });
      return null;
    }
    if (!active.config.autoSync && !force) {
      setStatus({ state: 'off' });
      return null;
    }
    running = true;
    clearRetry();
    setStatus({ state: 'syncing', lastError: null });
    try {
      const outcome =
        active.provider === 'cloud'
          ? await cloudSyncNow(db, active.config, await loadInstallId())
          : await syncNow(db, active.config, deviceLabel);
      failures = 0;
      const now = new Date().toISOString();
      setStatus({ state: 'idle', lastOutcome: outcome, lastRunAt: now, lastSyncedAt: now, dirty: false });
      return outcome;
    } catch (e) {
      if (e instanceof OfflineError || isNetworkError(e)) {
        // No signal: keep the changes queued and wait for connectivity.
        const dirty = e instanceof OfflineError ? e.pendingChanges : true;
        setStatus({ state: 'offline', lastError: null, lastRunAt: new Date().toISOString(), dirty });
      } else {
        failures += 1;
        setStatus({ state: 'error', lastError: e instanceof Error ? e.message : String(e), lastRunAt: new Date().toISOString() });
        // A rejected session, a deleted account or a full account will not fix itself; wait for the user.
        const needsUser = e instanceof CloudError && (e.status === 401 || e.status === 404 || e.status === 413);
        if (!stopped && !needsUser) scheduleRetry();
      }
      return null;
    } finally {
      running = false;
      if (queued) {
        queued = false;
        schedule();
      }
    }
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run(false);
    }, DEBOUNCE_MS);
  };

  const unsubscribe = subscribeChanges((kind) => {
    if (kind !== 'local') return;
    setStatus({ dirty: true });
    schedule();
  });

  const onForeground = () => {
    const now = Date.now();
    if (now - lastForegroundRun < FOREGROUND_THROTTLE_MS) return;
    lastForegroundRun = now;
    void run(false);
  };

  const onOnline = () => {
    if (status.state === 'offline' || status.state === 'error' || status.dirty) void run(false);
  };

  // Initial sync shortly after launch, once the saved last-synced time is known.
  lastForegroundRun = Date.now();
  void loadLastSyncedAt()
    .then((lastSyncedAt) => setStatus({ lastSyncedAt }))
    .catch(() => undefined)
    .then(() => run(false));

  return {
    runNow: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      return run(true);
    },
    onForeground,
    onOnline,
    stop: () => {
      stopped = true;
      unsubscribe();
      if (timer) clearTimeout(timer);
      clearRetry();
    },
  };
}

/** Lets screens reach the running controller (set by SyncController). */
let activeController: Controller | null = null;
export function setActiveSyncController(c: Controller | null) {
  activeController = c;
}
export function requestSyncNow(): Promise<SyncOutcome | null> {
  return activeController ? activeController.runNow() : Promise.resolve(null);
}
/** Call after connecting/disconnecting so the controller picks the config up. */
export function pokeSyncController(): void {
  void activeController?.runNow();
}
