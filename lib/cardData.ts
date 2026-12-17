/**
 * What the app keeps about a Magic card beyond its name, for the visual
 * deck list, the mana curve, legality and companion checks. Rows come from
 * Scryfall's collection endpoint and live in the local `cards` table (a
 * cache: not synced, not in backups). Pure parsing lives here; fetching is
 * in lib/scryfall.ts and storage in lib/repo.ts.
 */
import { normalizeKey } from './analytics';
import { parseDecklist } from './links';

export type CardData = {
  /** The name as the user wrote it (lower-cased, spacing collapsed): what a list line is looked up by. */
  name_key: string;
  /** Scryfall's full name, e.g. "Wear // Tear". */
  name: string;
  type_line: string;
  mana_cost: string;
  mana_value: number;
  /** WUBRG letters of the card's colours and colour identity. */
  colors: string;
  color_identity: string;
  /** Keyword abilities, e.g. ["Flying", "Companion"]. */
  keywords: string[];
  oracle_text: string;
  /** Scryfall format key → "legal" | "not_legal" | "banned" | "restricted". */
  legalities: Record<string, string>;
  image_small: string;
  image_normal: string;
  /** ISO time the row was fetched. */
  fetched_at: string;
};

/** A row as stored: JSON fields as text. */
export type CardDataRow = Omit<CardData, 'keywords' | 'legalities'> & { keywords: string; legalities: string };

export function toRow(c: CardData): CardDataRow {
  return { ...c, keywords: JSON.stringify(c.keywords), legalities: JSON.stringify(c.legalities) };
}

export function fromRow(r: CardDataRow): CardData {
  return { ...r, keywords: parseJson<string[]>(r.keywords, []), legalities: parseJson<Record<string, string>>(r.legalities, {}) };
}

function parseJson<T>(text: string, fallback: T): T {
  try {
    const v = JSON.parse(text) as unknown;
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}

type Face = { name?: string; mana_cost?: string; colors?: string[]; oracle_text?: string; type_line?: string; image_uris?: Record<string, string> };
type RawCard = Face & {
  cmc?: number;
  color_identity?: string[];
  keywords?: string[];
  legalities?: Record<string, string>;
  card_faces?: Face[];
};

/**
 * Pulls what the app keeps out of a Scryfall card object. Double-faced and
 * split cards take their cost, colours, text and picture from the front
 * face where the card itself has none.
 */
export function parseScryfallCard(raw: unknown, nameKey: string, fetchedAt: string): CardData | null {
  if (!raw || typeof raw !== 'object') return null;
  const card = raw as RawCard;
  if (typeof card.name !== 'string' || card.name === '') return null;
  const front = card.card_faces?.[0];
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const letters = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string').join('') : '');
  const text = card.oracle_text ?? (card.card_faces ?? []).map((f) => f.oracle_text ?? '').filter((t) => t !== '').join('\n//\n');
  const images = card.image_uris ?? front?.image_uris ?? {};
  const legalities: Record<string, string> = {};
  for (const [k, v] of Object.entries(card.legalities ?? {})) if (typeof v === 'string') legalities[k] = v;
  return {
    name_key: nameKey,
    name: card.name,
    type_line: str(card.type_line) || str(front?.type_line),
    mana_cost: str(card.mana_cost) || str(front?.mana_cost),
    mana_value: typeof card.cmc === 'number' ? card.cmc : 0,
    colors: letters(card.colors ?? front?.colors),
    color_identity: letters(card.color_identity),
    keywords: Array.isArray(card.keywords) ? card.keywords.filter((k): k is string => typeof k === 'string') : [],
    oracle_text: str(text),
    legalities,
    image_small: str(images.small),
    image_normal: str(images.normal),
    fetched_at: fetchedAt,
  };
}

/** Every key a Scryfall card answers to: its full name, each face's name and the name before " // ". */
export function cardKeys(card: { name: string; card_faces?: { name?: string }[] }): string[] {
  const keys = new Set<string>([normalizeKey(card.name)]);
  for (const face of card.card_faces ?? []) if (typeof face.name === 'string') keys.add(normalizeKey(face.name));
  const first = card.name.split(' // ')[0];
  if (first) keys.add(normalizeKey(first));
  return [...keys];
}

/**
 * Matches the cards Scryfall returned to the names that were asked for,
 * producing one row per requested name that was found.
 */
export function matchCollection(requested: string[], found: unknown[], fetchedAt: string): CardData[] {
  const out: CardData[] = [];
  for (const name of requested) {
    const key = normalizeKey(name);
    if (key === '') continue;
    const card = found.find((c) => c && typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string' && cardKeys(c as { name: string; card_faces?: { name?: string }[] }).includes(key));
    const parsed = card ? parseScryfallCard(card, key, fetchedAt) : null;
    if (parsed) out.push(parsed);
  }
  return out;
}

/**
 * Banned-and-restricted announcements land on Mondays at 4pm UK time, and
 * Scryfall's legalities follow within hours. A cached row is good until the
 * next announcement; this is the hour (UK time) after which rows fetched
 * before it are refreshed.
 */
export const ANNOUNCEMENT = { weekday: 1, hour: 18, zone: 'Europe/London' } as const;
/** Rows fetched within this long after an announcement are looked up once more after it, in case Scryfall was still catching up. */
export const SETTLE_MS = 24 * 3600000;

/** The offset of a time zone's wall clock from UTC at an instant, in ms (positive east of UTC); 0 when the runtime cannot say. */
function zoneOffsetMs(date: Date, zone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date);
    const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'), n('second')) - date.getTime();
  } catch {
    return 0;
  }
}

/** The most recent announcement cut-off (Monday 18:00 UK time) at or before `now`. */
export function lastAnnouncement(now: Date): Date {
  const wall = new Date(now.getTime() + zoneOffsetMs(now, ANNOUNCEMENT.zone)); // UK wall-clock time, read through the UTC getters
  const daysSinceMonday = (wall.getUTCDay() + 7 - ANNOUNCEMENT.weekday) % 7;
  let candidate = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() - daysSinceMonday, ANNOUNCEMENT.hour);
  if (candidate > wall.getTime()) candidate -= 7 * 86400000;
  // Back from wall-clock time to an instant, with the offset in force at that moment (it can differ from now's across a clock change).
  const roughInstant = candidate - zoneOffsetMs(now, ANNOUNCEMENT.zone);
  return new Date(candidate - zoneOffsetMs(new Date(roughInstant), ANNOUNCEMENT.zone));
}

/** Whether a cached row should be refreshed: it predates the last announcement, or was fetched in the day after it and that day has passed. */
export function isStale(fetchedAt: string, now: Date): boolean {
  const t = Date.parse(fetchedAt);
  if (Number.isNaN(t)) return true;
  const cutoff = lastAnnouncement(now).getTime();
  if (t < cutoff) return true;
  return t < cutoff + SETTLE_MS && now.getTime() >= cutoff + SETTLE_MS;
}

/** Every distinct name key in a set of deck lists (main decks and sideboards), in first-seen order. */
export function collectCardKeys(decklists: readonly string[]): string[] {
  const keys = new Set<string>();
  for (const text of decklists) {
    const list = parseDecklist(text);
    for (const c of [...list.main, ...list.sideboard]) {
      const k = normalizeKey(c.name);
      if (k !== '') keys.add(k);
    }
  }
  return [...keys];
}

/** The keys that need a Scryfall lookup: not in the cache, or stale. */
export function keysToFetch(keys: readonly string[], cached: ReadonlyMap<string, CardData>, now: Date): string[] {
  return keys.filter((k) => {
    const row = cached.get(k);
    return !row || isStale(row.fetched_at, now);
  });
}
