/**
 * Events (tournaments, leagues, FNMs) are identified by the `event_uid` on
 * each match: an id handed out when an event starts, which later matches
 * reuse to continue it. That is what lets two leagues on one day stay
 * apart and a two-day tournament stay together. The `event` text is the
 * name shown. Matches written before events had ids (or arriving from a
 * device that has not updated) have no `event_uid`; they fall back to one
 * event per name and day, or per name alone when the name contains
 * "Casual". Pure helpers for the Events tab, the event page and the match
 * form.
 */
import { groupBy, normalizeKey, type Group, type MatchLike } from './analytics';
import { newUid } from './uid';

export type EventMatch = MatchLike & { event: string; event_uid: string; deck_name: string; played_at: string; created_at: string };

export type EventSummary<T extends EventMatch> = Group<T> & {
  /** The event's id (see `eventIdOf`). */
  id: string;
  /** The event name as typed on its newest match; `label` adds "(2)" when another event shares name and day. */
  name: string;
  /** First and last day a match was played, ISO dates. */
  first: string;
  last: string;
  /** Names of the decks played, most matches first. */
  decks: string[];
};

/** The id a match's event is grouped by: its `event_uid`, or the legacy name + day key when it has none. */
export function eventIdOf(m: { event: string; event_uid: string; played_at: string }): string {
  return m.event_uid !== '' ? m.event_uid : legacyEventId(m.event, m.played_at);
}

/** The id of an event that has no stored id: its name (case and spacing ignored) and day, or the name alone for casual play. */
export function legacyEventId(name: string, date: string): string {
  const key = normalizeKey(name);
  if (key === '') return '';
  return isCasualEvent(key) ? key : `${key}|${date}`;
}

/** A fresh id for an event that is starting now. */
export function newEventId(): string {
  return newUid();
}

/** True for casual play ("Casual", "Casual Modern night"…), which continues across days by default. */
export function isCasualEvent(name: string): boolean {
  return /casual/i.test(name);
}

/**
 * Named events, most recently played first; matches without an event are
 * left out. `matches` newest first, as the repository lists them, so each
 * event is named after its newest match.
 */
export function groupEvents<T extends EventMatch>(matches: T[]): EventSummary<T>[] {
  const events = groupBy(matches, (m) => eventIdOf(m), (m) => m.event)
    .filter((g) => g.key !== '' && normalizeKey(g.matches[0].event) !== '')
    .map((g) => {
      const days = g.matches.map((m) => m.played_at).sort();
      const decks = groupBy(g.matches, (m) => m.deck_name).map((d) => d.label);
      return { ...g, id: g.key, name: g.label, first: days[0], last: days[days.length - 1], decks };
    })
    .sort((a, b) => (a.last !== b.last ? (a.last < b.last ? 1 : -1) : b.record.matches - a.record.matches || a.name.localeCompare(b.name)));
  // Two events with one name on one day are told apart by a number, in the order they were started.
  const twins = new Map<string, EventSummary<T>[]>();
  for (const e of events) {
    const key = `${normalizeKey(e.name)}|${e.first}`;
    twins.set(key, [...(twins.get(key) ?? []), e]);
  }
  for (const group of twins.values()) {
    if (group.length < 2) continue;
    group
      .slice()
      .sort((a, b) => startedAt(a).localeCompare(startedAt(b)))
      .forEach((e, i) => {
        e.label = `${e.name} (${i + 1})`;
      });
  }
  return events;
}

function startedAt<T extends EventMatch>(e: EventSummary<T>): string {
  return e.matches.map((m) => m.created_at).sort()[0];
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

/** How an event's days read on a chip: "today", "yesterday", or the span. */
export function describeDays(first: string, last: string, today: string): string {
  if (first === last) {
    if (first === today) return 'today';
    if (first === shiftDay(today, -1)) return 'yesterday';
  }
  return formatDaySpan(first, last);
}

/**
 * The event to prefill on a new match: whatever event the most recently
 * logged match of `today` used, so rounds of one tournament need no retyping.
 * `matches` is newest logged first.
 */
export function suggestedEvent<T extends { event: string; played_at: string }>(matches: T[], today: string): string {
  const latest = matches.find((m) => m.played_at === today && m.event.trim() !== '');
  return latest ? latest.event.trim() : '';
}

/**
 * The event a match with `name` on `date` continues when the user has not
 * picked one: an event of that name played on that day, or a casual event
 * of that name whenever it was played. Null means a new event starts.
 */
export function resolveEvent<T extends EventMatch>(events: EventSummary<T>[], name: string, date: string): EventSummary<T> | null {
  const key = normalizeKey(name);
  if (key === '') return null;
  return events.find((e) => normalizeKey(e.name) === key && (isCasualEvent(key) || (e.first <= date && date <= e.last))) ?? null;
}

/** True when `name` refers to the same event as `other` (case and spacing ignored). */
export function sameEvent(name: string, other: string): boolean {
  return normalizeKey(name) === normalizeKey(other);
}

/** `iso` moved by `days` days (UTC arithmetic on a YYYY-MM-DD string). */
export function shiftDay(iso: string, days: number): string {
  const d = parseDay(iso);
  if (!d) return iso;
  return new Date(Date.UTC(d.year, d.month - 1, d.day + days)).toISOString().slice(0, 10);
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
