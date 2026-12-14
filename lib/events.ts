/**
 * Events (tournaments, leagues, FNMs) are the `event` text on each match;
 * grouping that text is what makes an event. Pure helpers for the Events
 * tab, the event page and the match form's prefill.
 */
import { groupBy, normalizeKey, type Group, type MatchLike } from './analytics';

export type EventMatch = MatchLike & { event: string; deck_name: string; played_at: string };

export type EventSummary<T extends EventMatch> = Group<T> & {
  /** First and last day a match was played, ISO dates. */
  first: string;
  last: string;
  /** Names of the decks played, most matches first. */
  decks: string[];
};

/** Named events, most recent last-played day first; matches without an event are left out. */
export function groupEvents<T extends EventMatch>(matches: T[]): EventSummary<T>[] {
  return groupBy(matches, (m) => m.event)
    .filter((g) => g.key !== '')
    .map((g) => {
      const days = g.matches.map((m) => m.played_at).sort();
      const decks = groupBy(g.matches, (m) => m.deck_name).map((d) => d.label);
      return { ...g, first: days[0], last: days[days.length - 1], decks };
    })
    .sort((a, b) => (a.last !== b.last ? (a.last < b.last ? 1 : -1) : b.record.matches - a.record.matches || a.label.localeCompare(b.label)));
}

/** "14 Dec 2026", "13–14 Dec 2026" or "28 Nov – 2 Dec 2026"; the raw strings if they do not parse. */
export function formatDaySpan(first: string, last: string): string {
  const a = parseDay(first);
  const b = parseDay(last);
  if (!a || !b) return first === last ? first : `${first} – ${last}`;
  const day = (d: Day) => `${d.day} ${MONTHS[d.month - 1]}`;
  if (first === last) return `${day(a)} ${a.year}`;
  if (a.year === b.year && a.month === b.month) return `${a.day}–${b.day} ${MONTHS[a.month - 1]} ${a.year}`;
  if (a.year === b.year) return `${day(a)} – ${day(b)} ${a.year}`;
  return `${day(a)} ${a.year} – ${day(b)} ${b.year}`;
}

/**
 * The event to prefill on a new match: whatever event the most recently
 * logged match of `today` used, so rounds of one tournament need no retyping.
 * `matches` is newest first (as the repository lists them).
 */
export function suggestedEvent<T extends { event: string; played_at: string }>(matches: T[], today: string): string {
  const latest = matches.find((m) => m.played_at === today && m.event.trim() !== '');
  return latest ? latest.event.trim() : '';
}

/** True when `name` refers to the same event as `other` (case and spacing ignored). */
export function sameEvent(name: string, other: string): boolean {
  return normalizeKey(name) === normalizeKey(other);
}

type Day = { year: number; month: number; day: number };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseDay(iso: string): Day | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year: Number(m[1]), month, day: Number(m[3]) };
}
