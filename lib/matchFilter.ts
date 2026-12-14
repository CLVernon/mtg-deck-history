import { matchOutcome, normalizeKey, type Outcome } from './analytics';
import type { MatchWithContext } from './types';

export type MatchFilters = {
  /** Free text; every whitespace-separated word must appear in some searchable field. */
  query: string;
  versionId: number | null;
  outcome: Outcome | null;
  playDraw: 'play' | 'draw' | null;
  event: string | null;
  opponentDeck: string | null;
};

export const emptyFilters = (): MatchFilters => ({
  query: '',
  versionId: null,
  outcome: null,
  playDraw: null,
  event: null,
  opponentDeck: null,
});

export function hasActiveFilters(f: MatchFilters): boolean {
  return f.query.trim() !== '' || f.versionId !== null || f.outcome !== null || f.playDraw !== null || f.event !== null || f.opponentDeck !== null;
}

function haystack(m: MatchWithContext): string {
  return normalizeKey(
    [m.opponent_name, m.opponent_deck, m.event, m.notes, m.game1_notes, m.game2_notes, m.game3_notes, m.sideboarded, m.played_at].join('\n')
  );
}

export function filterMatches(matches: MatchWithContext[], f: MatchFilters): MatchWithContext[] {
  const words = normalizeKey(f.query).split(' ').filter((w) => w !== '');
  return matches.filter((m) => {
    if (f.versionId !== null && m.version_id !== f.versionId) return false;
    if (f.outcome !== null && matchOutcome(m) !== f.outcome) return false;
    if (f.playDraw !== null && m.play_draw !== f.playDraw) return false;
    if (f.event !== null && normalizeKey(m.event) !== normalizeKey(f.event)) return false;
    if (f.opponentDeck !== null && normalizeKey(m.opponent_deck) !== normalizeKey(f.opponentDeck)) return false;
    if (words.length > 0) {
      const text = haystack(m);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
}

/** Distinct non-empty values of a field, most frequent first, for filter chips. */
export function distinctValues(matches: MatchWithContext[], field: 'event' | 'opponent_deck'): string[] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const m of matches) {
    const label = m[field].trim();
    if (label === '') continue;
    const key = normalizeKey(label);
    const c = counts.get(key);
    if (c) c.n += 1;
    else counts.set(key, { label, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map((c) => c.label);
}
