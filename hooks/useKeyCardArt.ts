import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { fillMissingArt } from '@/lib/keyCardArt';
import { setDeckArt } from '@/lib/repo';
import { fetchCard } from '@/lib/scryfall';
import type { Deck } from '@/lib/types';

/** Card names Scryfall had no art for; asked about once per session. */
const noArt = new Set<string>();

/**
 * Once a screen has its decks, fetches art for any key card that lacks it
 * and calls `reload` when something was saved, so the initials placeholder
 * gives way to the art without an edit.
 */
export function useKeyCardArt(decks: readonly Pick<Deck, 'id' | 'key_card' | 'key_card_image'>[] | null | undefined, reload: () => void | Promise<void>): void {
  const db = useSQLiteContext();
  useEffect(() => {
    if (!decks || decks.length === 0) return;
    let cancelled = false;
    void fillMissingArt(decks, fetchCard, (id, image) => setDeckArt(db, id, image), noArt).then((filled) => {
      if (filled > 0 && !cancelled) void reload();
    });
    return () => {
      cancelled = true;
    };
    // Re-run when the deck set changes, not when `reload` is recreated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, decks]);
}
