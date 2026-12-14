import { useEffect, useState } from 'react';

import { autocompleteCards } from '@/lib/scryfall';

/**
 * Card names to offer while typing: the local names first (a deck's own
 * cards, offered even before anything is typed), then Scryfall's matches
 * once two characters are in. Quiet when offline.
 */
export function useCardNameSuggestions(query: string, local: string[] = []): string[] {
  const [remote, setRemote] = useState<string[]>([]);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const handle = setTimeout(async () => {
      const names = await autocompleteCards(q, controller.signal);
      if (!controller.signal.aborted) setRemote(names);
    }, 250);
    return () => {
      controller.abort();
      clearTimeout(handle);
    };
  }, [q]);

  if (q.length < 2) return local;
  const seen = new Set(local.map((n) => n.toLowerCase()));
  return [...local, ...remote.filter((n) => !seen.has(n.toLowerCase()))];
}
