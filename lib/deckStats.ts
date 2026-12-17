/**
 * What a deck list looks like once its cards are known: grouped by type,
 * its mana curve and legality in the deck's format. Pure;
 * cards without data fall into an "Unknown" group and are left out of the
 * numbers that need them.
 */
import { normalizeKey } from './analytics';
import type { CardData } from './cardData';
import type { ParsedCard } from './links';

export type CardLookup = (name: string) => CardData | undefined;

export function lookupIn(data: ReadonlyMap<string, CardData>): CardLookup {
  return (name) => data.get(normalizeKey(name));
}

export const TYPE_GROUPS = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Other'] as const;
export type TypeGroup = (typeof TYPE_GROUPS)[number];

/** The group a card is filed under: the first of TYPE_GROUPS on its front face's type line. */
export function typeGroup(typeLine: string): TypeGroup {
  const front = typeLine.split(' // ')[0].split('—')[0];
  for (const t of TYPE_GROUPS) if (t !== 'Other' && new RegExp(`\\b${t}\\b`, 'i').test(front)) return t;
  return 'Other';
}

/** Whether a card's front face is a land (an artifact land or a land creature included). */
export function isLandType(typeLine: string): boolean {
  return /\bLand\b/i.test(typeLine.split(' // ')[0].split('—')[0]);
}

export type TypeSection = { group: TypeGroup | 'Unknown'; count: number; cards: ParsedCard[] };

/** Cards by type in TYPE_GROUPS order (cards without data last), each section with its card count. */
export function groupByType(cards: ParsedCard[], lookup: CardLookup): TypeSection[] {
  const sections = new Map<TypeGroup | 'Unknown', ParsedCard[]>();
  for (const c of cards) {
    const data = lookup(c.name);
    const group = data ? typeGroup(data.type_line) : 'Unknown';
    sections.set(group, [...(sections.get(group) ?? []), c]);
  }
  const order: (TypeGroup | 'Unknown')[] = [...TYPE_GROUPS, 'Unknown'];
  return order
    .filter((g) => sections.has(g))
    .map((g) => {
      const list = sections.get(g)!;
      return { group: g, count: list.reduce((n, c) => n + c.quantity, 0), cards: list };
    });
}

export type CurveBar = { label: string; count: number };

/** Nonland cards by mana value, 0 to 7+; cards without data are skipped. */
export function manaCurve(cards: ParsedCard[], lookup: CardLookup): CurveBar[] {
  const bars = Array.from({ length: 8 }, (_, i) => ({ label: i === 7 ? '7+' : String(i), count: 0 }));
  for (const c of cards) {
    const data = lookup(c.name);
    if (!data || isLandType(data.type_line)) continue;
    bars[Math.min(7, Math.max(0, Math.round(data.mana_value)))].count += c.quantity;
  }
  return bars;
}

/** Average mana value of the nonland cards that have data; null when none do. */
export function averageManaValue(cards: ParsedCard[], lookup: CardLookup): number | null {
  let total = 0;
  let n = 0;
  for (const c of cards) {
    const data = lookup(c.name);
    if (!data || isLandType(data.type_line)) continue;
    total += data.mana_value * c.quantity;
    n += c.quantity;
  }
  return n === 0 ? null : total / n;
}

/** Scryfall's key for a deck format the app names, or null when there is no such format (Limited, a custom name). */
export function scryfallFormat(format: string): string | null {
  const key = format.trim().toLowerCase();
  if (key === '') return null;
  const known = ['standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper', 'commander', 'historic', 'timeless', 'alchemy', 'brawl', 'penny', 'oathbreaker', 'premodern'];
  if (key === 'edh') return 'commander';
  return known.includes(key) ? key : null;
}

export type LegalityProblem = { name: string; status: string };
export type Legality = { format: string | null; checked: number; unknown: number; problems: LegalityProblem[] };

/** Which cards (main and side) are not legal in the format: banned, restricted or simply not legal there. */
export function legality(cards: ParsedCard[], lookup: CardLookup, format: string): Legality {
  const key = scryfallFormat(format);
  const out: Legality = { format: key, checked: 0, unknown: 0, problems: [] };
  if (!key) return out;
  const seen = new Set<string>();
  for (const c of cards) {
    const data = lookup(c.name);
    if (!data) {
      out.unknown += 1;
      continue;
    }
    out.checked += 1;
    const status = data.legalities[key] ?? 'not_legal';
    const k = normalizeKey(data.name);
    if (status !== 'legal' && !seen.has(k)) {
      seen.add(k);
      out.problems.push({ name: data.name, status });
    }
  }
  return out;
}

/** "banned", "restricted" or "not legal" for a Scryfall legality status. */
export function describeStatus(status: string): string {
  return status === 'banned' ? 'banned' : status === 'restricted' ? 'restricted' : 'not legal';
}

export type CostColumn = { key: string; label: string; count: number; cards: ParsedCard[] };

const COLUMN_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', 'land', 'unknown'];
const COLUMN_LABELS: Record<string, string> = { '7': '7+', land: 'Lands', unknown: 'Not looked up' };

/**
 * Cards in columns by mana value, as MTGO lays a deck out: nonland cards
 * from 0 to 7+, then lands, then cards without data. Empty columns are left
 * out; each column is sorted by card type, then name.
 */
export function costColumns(cards: ParsedCard[], lookup: CardLookup): CostColumn[] {
  const buckets = new Map<string, ParsedCard[]>();
  for (const c of cards) {
    const data = lookup(c.name);
    const key = !data ? 'unknown' : isLandType(data.type_line) ? 'land' : String(Math.min(7, Math.max(0, Math.round(data.mana_value))));
    buckets.set(key, [...(buckets.get(key) ?? []), c]);
  }
  const rank = (c: ParsedCard) => {
    const data = lookup(c.name);
    return data ? TYPE_GROUPS.indexOf(typeGroup(data.type_line)) : TYPE_GROUPS.length;
  };
  return COLUMN_ORDER.filter((k) => buckets.has(k)).map((k) => {
    const list = [...buckets.get(k)!].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    return { key: k, label: COLUMN_LABELS[k] ?? k, count: list.reduce((n, c) => n + c.quantity, 0), cards: list };
  });
}

export type Tile = { card: ParsedCard; /** 1-based copy number when each copy is its own tile, 0 for the one tile per card. */ copy: number };

/** The tiles a column draws: one per card with its count, or one per copy. */
export function tilesFor(cards: ParsedCard[], eachCopy: boolean): Tile[] {
  if (!eachCopy) return cards.map((card) => ({ card, copy: 0 }));
  return cards.flatMap((card) => Array.from({ length: Math.max(1, card.quantity) }, (_, i) => ({ card, copy: i + 1 })));
}
