/**
 * Events (tournaments, leagues, FNMs) are the `event` text on each match
 * together with the day it was played: "FNM" on two Fridays is two events.
 * The exception is casual play: an event with "Casual" in its name is one
 * event however many days it spans. Pure helpers for the Events tab, the
 * event page and the match form's prefill.
 */
import { groupBy, normalizeKey, type Group, type MatchLike } from './analytics';

export type EventMatch = MatchLike & { event: string; deck_name: string; played_at: string };

export type EventSummary<T extends EventMatch> = Group<T> & {
  /** The event name as typed (the group's `label` is the full title). */
  name: string;
  /** The day the event was played, ISO date; null for a casual event, which spans days. */
  date: string | null;
  /** First and last day a match was played, ISO dates (the same day unless casual). */
  first: string;
  last: string;
  /** Names of the decks played, most matches first. */
  decks: string[];
};

/**
 * Named events, one per event name and day (casual ones per name only),
 * most recently played first; matches without an event are left out. Each
 * group's `label` is the event's full title ("FNM - 12 Dec 2026").
 */
export function groupEvents<T extends EventMatch>(matches: T[]): EventSummary<T>[] {
  return groupBy(matches, (m) => eventKey(m.event, m.played_at), (m) => m.event)
    .filter((g) => normalizeKey(g.matches[0].event) !== '')
    .map((g) => {
      const name = g.label;
      const days = g.matches.map((m) => m.played_at).sort();
      const first = days[0];
      const last = days[days.length - 1];
      const date = isCasualEvent(name) ? null : last;
      const decks = groupBy(g.matches, (m) => m.deck_name).map((d) => d.label);
      return { ...g, label: eventTitle(name, date), name, date, first, last, decks };
    })
    .sort((a, b) => (a.last !== b.last ? (a.last < b.last ? 1 : -1) : b.record.matches - a.record.matches || a.name.localeCompare(b.name)));
}

/** True for casual play ("Casual", "Casual Modern night"…), which is one event across days. */
export function isCasualEvent(name: string): boolean {
  return /casual/i.test(name);
}

/**
 * The grouping key of an event: its name (case and spacing ignored) and the
 * day it was played, or the name alone for a casual event.
 */
export function eventKey(name: string, date: string): string {
  const key = normalizeKey(name);
  if (key === '') return '';
  return isCasualEvent(key) ? key : `${key}|${date}`;
}

/** How an event is named everywhere: "FNM - 12 Dec 2026", or just the name for a casual event. */
export function eventTitle(name: string, date: string | null): string {
  const trimmed = name.trim();
  return date === null || isCasualEvent(trimmed) ? trimmed : `${trimmed} - ${formatDay(date)}`;
}

/** "14 Dec 2026"; the raw string if it does not parse. */
export function formatDay(iso: string): string {
  return formatDaySpan(iso, iso);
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
