/** The parts of the sync status that summaries depend on (see `SyncStatus` in syncManager). */
export type SyncStatusLike = {
  state: 'off' | 'idle' | 'syncing' | 'offline' | 'error';
  dirty: boolean;
};

/** One line saying whether GitHub sync is set up and healthy, for menus and settings rows. */
export function syncSummary(status: SyncStatusLike): string {
  switch (status.state) {
    case 'off':
      return 'Not set up';
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return status.dirty ? 'Offline · changes waiting' : 'Offline';
    case 'error':
      return 'Last sync failed · will retry';
    default:
      return status.dirty ? 'Connected · changes waiting' : 'Connected';
  }
}
