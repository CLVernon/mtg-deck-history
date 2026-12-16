import { groupBy, matchOutcome, normalizeKey, type Group } from './analytics';
import type { MatchWithContext, SideboardGuideEntry, SideboardGuideEntryWithContext } from './types';
import { versionName } from './versions';

/**
 * Plans the deck has for other matchups, to borrow from when the opponent
 * deck being logged has none: one per opponent deck (the selected version's
 * plan, else the newest version's), filtered by `query` on the opponent
 * deck's name, plans for the selected version first, then alphabetical.
 * Empty plans (no cards in or out) are left out.
 */
export function similarGuides(entries: SideboardGuideEntryWithContext[], versionId: number, query: string, exclude = ''): SideboardGuideEntryWithContext[] {
  const q = normalizeKey(query);
  const skip = normalizeKey(exclude);
  const best = new Map<string, SideboardGuideEntryWithContext>();
  for (const e of entries) {
    const key = normalizeKey(e.opponent_deck);
    if (key === skip || (e.cards_in.trim() === '' && e.cards_out.trim() === '')) continue;
    if (q !== '' && !key.includes(q)) continue;
    const held = best.get(key);
    // Entries arrive newest version first, so the first one seen is the newest; the selected version beats it.
    if (!held || (e.version_id === versionId && held.version_id !== versionId)) best.set(key, e);
  }
  return [...best.values()].sort((a, b) => {
    const as = a.version_id === versionId ? 0 : 1;
    const bs = b.version_id === versionId ? 0 : 1;
    return as !== bs ? as - bs : a.opponent_deck.localeCompare(b.opponent_deck, undefined, { sensitivity: 'base' });
  });
}

/** One distinct way the deck has been sideboarded against an opponent deck before. */
export type PastPlan = {
  sideboarded: string;
  /** How many earlier matches used exactly this plan. */
  count: number;
  /** Most recent date it was used. */
  lastPlayed: string;
  record: string;
  /** True when at least one of those matches was with the version being logged. */
  sameVersion: boolean;
  /** Versions it was used with, highest first, e.g. ["v1.1", "v1"]. */
  versions: string[];
  /** True when the plan is the same set of lines as the guide's cards in/out. */
  matchesGuide: boolean;
};

/** One earlier match's notes against the opponent deck, for the match form's notebook. */
export type MatchupNote = {
  matchId: number;
  playedAt: string;
  /** "W 2-1 · v1.1 · FNM · vs Alice · on the play" */
  heading: string;
  /** "Game 1: …" lines and the match notes, in order, blanks skipped. */
  lines: string[];
};

/** Turns earlier matches (newest first) into readable notes; matches without notes are left out. */
export function matchupNotes(matches: MatchWithContext[]): MatchupNote[] {
  const out: MatchupNote[] = [];
  for (const m of matches) {
    const lines = [
      m.game1_notes.trim() ? `Game 1: ${m.game1_notes.trim()}` : '',
      m.game2_notes.trim() ? `Game 2: ${m.game2_notes.trim()}` : '',
      m.game3_notes.trim() ? `Game 3: ${m.game3_notes.trim()}` : '',
      m.notes.trim(),
    ].filter((l) => l !== '');
    if (lines.length === 0) continue;
    const games = `${m.game_wins}-${m.game_losses}${m.game_draws ? `-${m.game_draws}` : ''}`;
    const heading = [
      `${matchOutcome(m)} ${games}`,
      versionName(m),
      m.event.trim() || '',
      m.opponent_name.trim() ? `vs ${m.opponent_name.trim()}` : '',
      m.play_draw === 'play' ? 'on the play' : m.play_draw === 'draw' ? 'on the draw' : '',
    ]
      .filter((p) => p !== '')
      .join(' · ');
    out.push({ matchId: m.id, playedAt: m.played_at, heading, lines });
  }
  return out;
}

/**
 * Opponent decks that `matches` were played against but that none of
 * `entries` (a version's guide) covers, most played first: the matchups a
 * guide is still missing. Matches with no opponent deck are left out.
 */
export function unplannedMatchups<T extends MatchWithContext>(matches: T[], entries: Pick<SideboardGuideEntry, 'opponent_deck'>[]): Group<T>[] {
  const planned = new Set(entries.map((e) => normalizeKey(e.opponent_deck)));
  return groupBy(matches, (m) => m.opponent_deck).filter((g) => g.key !== '' && !planned.has(g.key));
}

/** Lines of a plan in canonical form so "+2 Wear // Tear\n-2 Bolt" equals "-2 bolt\n+2 wear // tear". */
export function planKey(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => normalizeKey(line))
    .filter((line) => line !== '')
    .sort()
    .join('\n');
}

/**
 * Groups earlier matches (newest first) by their sideboarding text. Plans used
 * with the selected version come first, then by recency.
 */
export function summarizePastPlans(matches: MatchWithContext[], versionId: number, guideText: string): PastPlan[] {
  const guideKey = planKey(guideText);
  const groups = new Map<string, { plan: PastPlan; versionIds: Set<number>; w: number; l: number; d: number }>();
  for (const m of matches) {
    const key = planKey(m.sideboarded);
    if (key === '') continue;
    const outcome = matchOutcome(m);
    let g = groups.get(key);
    if (!g) {
      g = {
        plan: {
          sideboarded: m.sideboarded.trim(),
          count: 0,
          lastPlayed: m.played_at,
          record: '',
          sameVersion: false,
          versions: [],
          matchesGuide: guideKey !== '' && key === guideKey,
        },
        versionIds: new Set(),
        w: 0,
        l: 0,
        d: 0,
      };
      groups.set(key, g);
    }
    g.plan.count += 1;
    if (m.played_at > g.plan.lastPlayed) g.plan.lastPlayed = m.played_at;
    if (m.version_id === versionId) g.plan.sameVersion = true;
    if (!g.versionIds.has(m.version_id)) {
      g.versionIds.add(m.version_id);
      g.plan.versions.push(versionName(m));
    }
    if (outcome === 'W') g.w += 1;
    else if (outcome === 'L') g.l += 1;
    else g.d += 1;
  }
  return [...groups.values()]
    .map((g) => ({ ...g.plan, record: g.d > 0 ? `${g.w}-${g.l}-${g.d}` : `${g.w}-${g.l}` }))
    .sort((a, b) => Number(b.sameVersion) - Number(a.sameVersion) || (a.lastPlayed < b.lastPlayed ? 1 : a.lastPlayed > b.lastPlayed ? -1 : 0) || b.count - a.count);
}
