/** The parts of the sync status that summaries depend on (see `SyncStatus` in syncManager). */
export type SyncStatusLike = {
  state: 'off' | 'idle' | 'syncing' | 'offline' | 'error';
  dirty: boolean;
  lastSyncedAt: string | null;
  /** The last failure waits for the user instead of retrying. */
  needsUser?: boolean;
};

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", or the date once it is over a week old. */
export function formatAgo(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString();
}

/** One line saying whether sync is set up and healthy, and when it last completed, for menus. */
export function syncSummary(status: SyncStatusLike, now: number = Date.now()): string {
  const synced = status.lastSyncedAt ? `last synced ${formatAgo(status.lastSyncedAt, now)}` : 'never synced';
  switch (status.state) {
    case 'off':
      return 'Not set up';
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return `Offline${status.dirty ? ' · changes waiting' : ''} · ${synced}`;
    case 'error':
      return status.needsUser ? `Sync paused, needs you · ${synced}` : `Sync failed, will retry · ${synced}`;
    default:
      return status.dirty ? `Changes waiting · ${synced}` : `Connected · ${synced}`;
  }
}

/** What a sync run did, as the sync manager reports it. */
export type SyncOutcomeLike =
  | { kind: 'nothing' }
  | { kind: 'pushed'; matches: number }
  | { kind: 'merged'; added: number; updated: number; deleted: number; pushed: boolean };

export function describeOutcome(o: SyncOutcomeLike): string {
  switch (o.kind) {
    case 'nothing':
      return 'Nothing to sync.';
    case 'pushed':
      return `Pushed ${o.matches} ${o.matches === 1 ? 'match' : 'matches'}.`;
    case 'merged': {
      const parts = [
        o.added ? `${o.added} added` : null,
        o.updated ? `${o.updated} updated` : null,
        o.deleted ? `${o.deleted} removed` : null,
      ].filter(Boolean);
      return `Merged${parts.length ? `: ${parts.join(', ')}` : ''}${o.pushed ? ', pushed' : ''}.`;
    }
  }
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

/** After a failed background sync: retry after 30 s, then doubling up to 5 minutes, until a run succeeds. */
export const RETRY_BACKOFF_MS = [30_000, 60_000, 120_000, 300_000];

export function retryDelayFor(failures: number): number {
  return RETRY_BACKOFF_MS[Math.min(Math.max(failures, 1), RETRY_BACKOFF_MS.length) - 1];
}
