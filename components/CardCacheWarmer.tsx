import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { warmCardCache } from '@/lib/cardCache';
import { subscribeChanges } from '@/lib/changes';

/** How long after a sync or import to wait before warming, so a burst of changes is one run. */
const SETTLE_MS = 3000;

/**
 * Fills the card cache for every deck list on the device in the background:
 * once at start-up, and again a moment after a sync or import brings new
 * lists. Renders nothing; fails quietly offline.
 */
export function CardCacheWarmer() {
  const db = useSQLiteContext();
  useEffect(() => {
    let controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      controller.abort();
      controller = new AbortController();
      void warmCardCache(db, controller.signal).catch(() => undefined);
    };
    run();
    const unsubscribe = subscribeChanges((kind) => {
      if (kind !== 'replaced') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, SETTLE_MS);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
      controller.abort();
    };
  }, [db]);
  return null;
}
