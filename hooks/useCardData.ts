import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';

import { normalizeKey } from '@/lib/analytics';
import { fetchCards } from '@/lib/cardCache';
import { keysToFetch, type CardData } from '@/lib/cardData';
import { getCachedCards } from '@/lib/repo';

export type CardDataState = {
  /** Card data by name key (lower-cased name); absent when unknown or not fetched yet. */
  data: ReadonlyMap<string, CardData>;
  /** True while cards are still being looked up. */
  loading: boolean;
};

/**
 * Card data for a list of names: what the local cache has at once, then
 * whatever Scryfall knows about the rest (and refreshes rows that predate
 * the last ban announcement), stored for next time. Quiet when offline:
 * the map just stays short. `debounceMs` delays the network lookups, for a
 * list being typed.
 */
export function useCardData(names: readonly string[], options: { debounceMs?: number } = {}): CardDataState {
  const debounceMs = options.debounceMs ?? 0;
  const db = useSQLiteContext();
  const [data, setData] = useState<Map<string, CardData>>(() => new Map());
  const [loading, setLoading] = useState(false);
  const wanted = useMemo(() => [...new Set(names.map(normalizeKey).filter((k) => k !== ''))].sort().join('\n'), [names]);

  useEffect(() => {
    const keys = wanted === '' ? [] : wanted.split('\n');
    if (keys.length === 0) return;
    let cancelled = false;
    const controller = new AbortController();
    const run = async () => {
      setLoading(true);
      try {
        const cached = await getCachedCards(db, keys);
        if (cancelled) return;
        const map = new Map(cached.map((c) => [c.name_key, c]));
        setData(map);
        const missing = keysToFetch(keys, map, new Date());
        if (missing.length === 0) return;
        if (debounceMs > 0) {
          // While a list is being typed, wait for a pause before asking Scryfall.
          await new Promise((resolve) => setTimeout(resolve, debounceMs));
          if (cancelled) return;
        }
        await fetchCards(db, missing, {
          signal: controller.signal,
          onFound: (found) => {
            if (!cancelled) setData((prev) => new Map([...prev, ...found.map((c) => [c.name_key, c] as const)]));
          },
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [db, debounceMs, wanted]);

  return { data, loading };
}
