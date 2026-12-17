/**
 * What the app keeps about a Magic card beyond its name, for the visual
 * deck list, the mana curve, legality and companion checks. Rows come from
 * Scryfall's collection endpoint and live in the local `cards` table (a
 * cache: not synced, not in backups). Pure parsing lives here; fetching is
 * in lib/scryfall.ts and storage in lib/repo.ts.
 */
import { normalizeKey } from './analytics';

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
  /** Scryfall's USD price, or '' when it has none. */
  price_usd: string;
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
  prices?: { usd?: string | null };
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
    price_usd: str(card.prices?.usd),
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

/** How old a cached row may be before prices and legalities are refreshed, in days. */
export const CARD_DATA_MAX_AGE_DAYS = 7;

export function isStale(fetchedAt: string, now: Date): boolean {
  const t = Date.parse(fetchedAt);
  if (Number.isNaN(t)) return true;
  return now.getTime() - t > CARD_DATA_MAX_AGE_DAYS * 86400000;
}
