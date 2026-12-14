/** The parts of the sync status that summaries depend on (see `SyncStatus` in syncManager). */
export type SyncStatusLike = {
  state: 'off' | 'idle' | 'syncing' | 'offline' | 'error';
  dirty: boolean;
  lastSyncedAt: string | null;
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

/** One line saying whether GitHub sync is set up and healthy, and when it last completed, for menus. */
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
      return `Sync failed, will retry · ${synced}`;
    default:
      return status.dirty ? `Changes waiting · ${synced}` : `Connected · ${synced}`;
  }
}
