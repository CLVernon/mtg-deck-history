import type { SQLiteDatabase } from 'expo-sqlite';
import { useSyncExternalStore } from 'react';

import { exportBackup, importBackup } from './backup';
import { emitChange, subscribeChanges } from './changes';
import { changedSince, CloudClient, CloudError, rowsToBackup, type CloudSyncConfig, type SyncRow } from './cloudSync';
import { mergeBackups } from './merge';
import { isNetworkError } from './network';
import { clearTombstones } from './repo';
import { retryDelayFor } from './syncStatus';
import { forgetLegacySync, loadCloudMeta, loadCloudSyncConfig, loadInstallId, loadLastSyncedAt, saveCloudMeta } from './syncStore';

/**
 * Runs the account sync and exposes its state to the UI. One sync at a time;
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
   * 'off' when no account is signed in or auto sync is disabled.
   * 'offline' when the last attempt could not reach the server; it retries as
   * soon as the device is back online.
   */
  state: 'off' | 'idle' | 'syncing' | 'offline' | 'error';
  lastOutcome: SyncOutcome | null;
  lastError: string | null;
  /** HTTP status of the failure behind `lastError` when the server answered, else null. */
  lastErrorStatus: number | null;
  /** The failure needs the user (sign in again, free up room, confirm deletions): no automatic retry. */
  needsUser: boolean;
  lastRunAt: string | null;
  /** When this device last completed a sync, from the saved sync state; survives restarts. */
  lastSyncedAt: string | null;
  /** A local change happened since the last successful sync. */
  dirty: boolean;
};

let status: SyncStatus = { state: 'off', lastOutcome: null, lastError: null, lastErrorStatus: null, needsUser: false, lastRunAt: null, lastSyncedAt: null, dirty: false };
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

/** The server could not be reached; `pendingChanges` says whether local data differs from the last sync. */
export class OfflineError extends Error {
  pendingChanges: boolean;
  constructor(pendingChanges: boolean, cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Offline');
    this.name = 'OfflineError';
    this.pendingChanges = pendingChanges;
  }
}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1500;

/** `force` confirms deletions the server refused as a likely wipe (409). */
export type SyncOptions = { force?: boolean };
/** After a forced push, later pushes stay forced this long, so deleting one more thing is not refused again. */
const FORCE_WINDOW_MS = 15 * 60 * 1000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * One sync against the shared Cloudflare Worker, in a single request: send
 * the rows this device changed since its last push and receive what other
 * devices wrote since this device's cursor, then merge that in. Retries
 * when the Worker returns 5xx.
 */
export async function cloudSyncNow(db: SQLiteDatabase, config: CloudSyncConfig, installId: string, options: SyncOptions = {}): Promise<SyncOutcome> {
  const client = new CloudClient(config);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAY_MS * attempt);
    try {
      // Anything written from here on carries a later stamp and is pushed next time.
      const started = new Date().toISOString();
      const [meta, local] = await Promise.all([loadCloudMeta(), exportBackup(db)]);
      const toPush = changedSince(local, meta.fullPush ? null : meta.pushedUpTo);
      const force = options.force === true || (meta.forceUntil !== null && meta.forceUntil !== undefined && meta.forceUntil > started);

      const pulled: SyncRow[] = [];
      let cursor = meta.cursor;
      try {
        let push = toPush;
        for (let more = true; more; ) {
          const page = await client.sync({ device: installId, cursor, push, ...(force && push.length > 0 ? { force: true } : {}) });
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
      const forceUntil = options.force ? new Date(Date.now() + FORCE_WINDOW_MS).toISOString() : (meta.forceUntil ?? null);
      await saveCloudMeta({ cursor, pushedUpTo: started, fullPush: false, lastSyncedAt: new Date().toISOString(), forceUntil });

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

/**
 * The way out of a refused wipe (409): put back what this device deleted
 * from the account in the last quarter of an hour, forget this device's
 * deletions, and merge the whole account into this device. A snapshot
 * rather than a pull, because the server never sends a device its own rows
 * and the refused deletions were of rows this device had pushed.
 */
export async function keepAccountData(db: SQLiteDatabase, config: CloudSyncConfig, installId: string): Promise<{ restored: number }> {
  const client = new CloudClient(config);
  const { restored } = await client.restoreDeletions(installId);
  await clearTombstones(db);
  const [snapshot, local, meta] = await Promise.all([client.snapshot(), exportBackup(db), loadCloudMeta()]);
  const result = mergeBackups(local, rowsToBackup(snapshot.rows));
  if (result.localChanged) {
    await importBackup(db, result.merged);
    emitChange('replaced');
  }
  await saveCloudMeta({ ...meta, cursor: snapshot.seq });
  return { restored };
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
  runNow: (options?: SyncOptions) => Promise<SyncOutcome | null>;
  /** App came to the foreground: sync, throttled. */
  onForeground: () => void;
  /** Connectivity came back: sync now if anything failed or is waiting. */
  onOnline: () => void;
  stop: () => void;
};

export function startSyncController(db: SQLiteDatabase): Controller {
  void forgetLegacySync();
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

  const run = async (manual: boolean, options: SyncOptions = {}): Promise<SyncOutcome | null> => {
    if (stopped) return null;
    if (running) {
      queued = true;
      return null;
    }
    const config = await loadCloudSyncConfig();
    if (!config) {
      setStatus({ state: 'off' });
      return null;
    }
    if (!config.autoSync && !manual) {
      setStatus({ state: 'off' });
      return null;
    }
    running = true;
    clearRetry();
    setStatus({ state: 'syncing', lastError: null, lastErrorStatus: null, needsUser: false });
    try {
      const outcome = await cloudSyncNow(db, config, await loadInstallId(), options);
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
        // A rejected session, a deleted account, a full account or a refused wipe will not fix itself; wait for the user.
        const needsUser = e instanceof CloudError && (e.status === 401 || e.status === 404 || e.status === 409 || e.status === 413);
        setStatus({
          state: 'error',
          lastError: e instanceof Error ? e.message : String(e),
          lastErrorStatus: e instanceof CloudError ? e.status : null,
          needsUser,
          lastRunAt: new Date().toISOString(),
        });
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
    runNow: (options: SyncOptions = {}) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      return run(true, options);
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
export function requestSyncNow(options: SyncOptions = {}): Promise<SyncOutcome | null> {
  return activeController ? activeController.runNow(options) : Promise.resolve(null);
}
/** Call after connecting/disconnecting so the controller picks the config up. */
export function pokeSyncController(): void {
  void activeController?.runNow();
}
