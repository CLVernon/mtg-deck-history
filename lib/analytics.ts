/**
 * Pure analytics helpers. No React Native or SQLite imports so these can be
 * unit tested with plain Node.
 */

export type MatchLike = {
  game_wins: number;
  game_losses: number;
  game_draws: number;
  played_at: string;
  id?: number;
  play_draw?: 'play' | 'draw' | '';
};

export type Outcome = 'W' | 'L' | 'D';

export type Record = {
  matches: number;
  matchWins: number;
  matchLosses: number;
  matchDraws: number;
  gameWins: number;
  gameLosses: number;
  gameDraws: number;
};

export type Group<T extends MatchLike> = {
  key: string;
  label: string;
  record: Record;
  matches: T[];
};

export function matchOutcome(m: MatchLike): Outcome {
  if (m.game_wins > m.game_losses) return 'W';
  if (m.game_losses > m.game_wins) return 'L';
  return 'D';
}

export function emptyRecord(): Record {
  return {
    matches: 0,
    matchWins: 0,
    matchLosses: 0,
    matchDraws: 0,
    gameWins: 0,
    gameLosses: 0,
    gameDraws: 0,
  };
}

export function addToRecord(record: Record, m: MatchLike): Record {
  const outcome = matchOutcome(m);
  return {
    matches: record.matches + 1,
    matchWins: record.matchWins + (outcome === 'W' ? 1 : 0),
    matchLosses: record.matchLosses + (outcome === 'L' ? 1 : 0),
    matchDraws: record.matchDraws + (outcome === 'D' ? 1 : 0),
    gameWins: record.gameWins + m.game_wins,
    gameLosses: record.gameLosses + m.game_losses,
    gameDraws: record.gameDraws + m.game_draws,
  };
}

export function summarize(matches: MatchLike[]): Record {
  return matches.reduce(addToRecord, emptyRecord());
}

/** Match win rate as a fraction in [0, 1]. Draws are excluded. Null when no decided matches. */
export function matchWinRate(r: Record): number | null {
  const decided = r.matchWins + r.matchLosses;
  return decided === 0 ? null : r.matchWins / decided;
}

/** Game win rate as a fraction in [0, 1]. Draws are excluded. Null when no decided games. */
export function gameWinRate(r: Record): number | null {
  const decided = r.gameWins + r.gameLosses;
  return decided === 0 ? null : r.gameWins / decided;
}

export function formatRate(rate: number | null): string {
  if (rate === null) return '–';
  return `${Math.round(rate * 100)}%`;
}

export function formatRecord(r: Record, kind: 'match' | 'game' = 'match'): string {
  const [w, l, d] =
    kind === 'match'
      ? [r.matchWins, r.matchLosses, r.matchDraws]
      : [r.gameWins, r.gameLosses, r.gameDraws];
  return d > 0 ? `${w}-${l}-${d}` : `${w}-${l}`;
}

/** Normalizes free-text keys so "Mono red" and "mono Red " group together. */
export function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function groupBy<T extends MatchLike>(
  matches: T[],
  keyOf: (m: T) => string,
  labelOf: (m: T) => string = keyOf,
  options: { emptyLabel?: string } = {}
): Group<T>[] {
  const groups = new Map<string, Group<T>>();
  for (const m of matches) {
    const raw = keyOf(m);
    const key = normalizeKey(raw);
    const label = key === '' ? (options.emptyLabel ?? 'Unknown') : labelOf(m).trim();
    let g = groups.get(key);
    if (!g) {
      g = { key, label, record: emptyRecord(), matches: [] };
      groups.set(key, g);
    }
    g.record = addToRecord(g.record, m);
    g.matches.push(m);
  }
  return [...groups.values()].sort(compareGroups);
}

function compareGroups<T extends MatchLike>(a: Group<T>, b: Group<T>): number {
  if (b.record.matches !== a.record.matches) return b.record.matches - a.record.matches;
  const ra = matchWinRate(a.record) ?? -1;
  const rb = matchWinRate(b.record) ?? -1;
  if (rb !== ra) return rb - ra;
  return a.label.localeCompare(b.label);
}

export function sortByPlayedDesc<T extends MatchLike>(matches: T[]): T[] {
  return [...matches].sort((a, b) => {
    if (a.played_at !== b.played_at) return a.played_at < b.played_at ? 1 : -1;
    return (b.id ?? 0) - (a.id ?? 0);
  });
}

/** Outcomes of the most recent `count` matches, oldest first, so it reads left-to-right. */
export function recentForm(matches: MatchLike[], count = 10): Outcome[] {
  return sortByPlayedDesc(matches).slice(0, count).reverse().map(matchOutcome);
}

/** Current streak counted from the most recent match. */
export function currentStreak(matches: MatchLike[]): { outcome: Outcome; length: number } | null {
  const ordered = sortByPlayedDesc(matches);
  if (ordered.length === 0) return null;
  const outcome = matchOutcome(ordered[0]);
  let length = 0;
  for (const m of ordered) {
    if (matchOutcome(m) !== outcome) break;
    length += 1;
  }
  return { outcome, length };
}

/** Today's date as YYYY-MM-DD in local time. */
export function todayISODate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export type PlayDrawSplit = { play: Record; draw: Record; unknown: number };

/** Record split by whether game 1 was on the play or the draw. */
export function playDrawSplit(matches: MatchLike[]): PlayDrawSplit {
  const result: PlayDrawSplit = { play: emptyRecord(), draw: emptyRecord(), unknown: 0 };
  for (const m of matches) {
    if (m.play_draw === 'play') result.play = addToRecord(result.play, m);
    else if (m.play_draw === 'draw') result.draw = addToRecord(result.draw, m);
    else result.unknown += 1;
  }
  return result;
}
