/**
 * Filling the local card cache from Scryfall: the loop the deck list hook
 * and the background warmer share. Names Scryfall did not know (or could
 * not be reached for) are remembered for the session so they are not asked
 * for again and again.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { collectCardKeys, keysToFetch, matchCollection, type CardData } from './cardData';
import { getCachedCards, listDecklists, putCachedCards } from './repo';
import { COLLECTION_CHUNK, fetchCollection } from './scryfall';
import { nowIso } from './uid';

const unresolved = new Set<string>();

/** Scryfall asks for a short pause between requests. */
const PAUSE_MS = 120;

export type FetchOptions = {
  signal?: AbortSignal;
  /** Called with each batch of cards as it is stored. */
  onFound?: (cards: CardData[]) => void;
};

/**
 * Fetches and stores the given keys (already known to be missing or stale),
 * a chunk at a time. Stops quietly at the first request that gets no
 * answer, so an offline device just keeps what it had.
 */
export async function fetchCards(db: SQLiteDatabase, keys: readonly string[], options: FetchOptions = {}): Promise<void> {
  const wanted = keys.filter((k) => !unresolved.has(k));
  for (let i = 0; i < wanted.length; i += COLLECTION_CHUNK) {
    if (options.signal?.aborted) return;
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    const chunk = wanted.slice(i, i + COLLECTION_CHUNK);
    let found: CardData[];
    try {
      found = matchCollection(chunk, await fetchCollection(chunk, options.signal), nowIso());
    } catch {
      return; // offline or Scryfall down
    }
    if (options.signal?.aborted) return;
    await putCachedCards(db, found);
    const foundKeys = new Set(found.map((c) => c.name_key));
    for (const k of chunk) if (!foundKeys.has(k)) unresolved.add(k);
    if (found.length > 0) options.onFound?.(found);
  }
}

/**
 * Warms the cache for every card in every deck list on the device, so a
 * list opened offline still has its pictures, legality and companion
 * check. Reads the cache first and asks Scryfall only for what is missing
 * or stale, so a run with nothing to do makes no request.
 */
export async function warmCardCache(db: SQLiteDatabase, signal?: AbortSignal): Promise<number> {
  const keys = collectCardKeys(await listDecklists(db));
  if (keys.length === 0 || signal?.aborted) return 0;
  const cached = new Map((await getCachedCards(db, keys)).map((c) => [c.name_key, c]));
  const missing = keysToFetch(keys, cached, new Date());
  if (missing.length === 0) return 0;
  let stored = 0;
  await fetchCards(db, missing, { signal, onFound: (cards) => (stored += cards.length) });
  return stored;
}
