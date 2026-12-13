import { matchOutcome, normalizeKey } from './analytics';
import type { MatchWithContext } from './types';
import { versionName } from './versions';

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
