import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';

import { normalizeKey } from '@/lib/analytics';
import { isStale, matchCollection, type CardData } from '@/lib/cardData';
import { getCachedCards, putCachedCards } from '@/lib/repo';
import { COLLECTION_CHUNK, fetchCollection } from '@/lib/scryfall';
import { nowIso } from '@/lib/uid';

/** Names Scryfall did not know, or could not be reached for; not asked again this session. */
const unresolved = new Set<string>();

export type CardDataState = {
  /** Card data by name key (lower-cased name); absent when unknown or not fetched yet. */
  data: ReadonlyMap<string, CardData>;
  /** True while cards are still being looked up. */
  loading: boolean;
};

/**
 * Card data for a list of names: what the local cache has at once, then
 * whatever Scryfall knows about the rest (and refreshes rows older than a
 * week), stored for next time. Quiet when offline: the map just stays
 * short. `debounceMs` delays the network lookups, for a list being typed.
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
        const now = new Date();
        const missing = keys.filter((k) => (!map.has(k) || isStale(map.get(k)!.fetched_at, now)) && !unresolved.has(k));
        if (missing.length > 0 && debounceMs > 0) {
          // While a list is being typed, wait for a pause before asking Scryfall.
          await new Promise((resolve) => setTimeout(resolve, debounceMs));
          if (cancelled) return;
        }
        for (let i = 0; i < missing.length; i += COLLECTION_CHUNK) {
          const chunk = missing.slice(i, i + COLLECTION_CHUNK);
          let found: CardData[];
          try {
            found = matchCollection(chunk, await fetchCollection(chunk, controller.signal), nowIso());
          } catch {
            break; // offline or Scryfall down: keep what the cache had
          }
          if (cancelled) return;
          await putCachedCards(db, found);
          const foundKeys = new Set(found.map((c) => c.name_key));
          for (const k of chunk) if (!foundKeys.has(k)) unresolved.add(k);
          if (found.length > 0) setData((prev) => new Map([...prev, ...found.map((c) => [c.name_key, c] as const)]));
        }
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
