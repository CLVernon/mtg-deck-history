import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';

import { subscribeChanges } from '@/lib/changes';

/**
 * Runs a query every time the screen gains focus, so a list is fresh after
 * navigating back from an edit screen, and again whenever a sync replaces the
 * data. Returns the latest data plus a manual `reload` for in-place mutations.
 */
export function useFocusedQuery<T>(query: (db: SQLiteDatabase) => Promise<T>, deps: unknown[] = []) {
  const db = useSQLiteContext();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const result = await query(db);
      if (id === requestId.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e : new Error(String(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, ...deps]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  // A background sync can rewrite the database while this screen is open.
  useEffect(() => subscribeChanges((kind) => kind === 'replaced' && void reload()), [reload]);

  return { data, error, reload, loading: data === null && error === null };
}
