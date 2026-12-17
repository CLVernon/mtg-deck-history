/**
 * What a deck list looks like once its cards are known: grouped by type,
 * its mana curve, legality in the deck's format and a rough price. Pure;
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
    if (!data || typeGroup(data.type_line) === 'Land') continue;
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
    if (!data || typeGroup(data.type_line) === 'Land') continue;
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

/** Rough USD total of the cards with a price, and how many cards had none. */
export function totalPrice(cards: ParsedCard[], lookup: CardLookup): { usd: number; unpriced: number } {
  let usd = 0;
  let unpriced = 0;
  for (const c of cards) {
    const price = Number(lookup(c.name)?.price_usd ?? '');
    if (!lookup(c.name)?.price_usd || Number.isNaN(price)) unpriced += c.quantity;
    else usd += price * c.quantity;
  }
  return { usd, unpriced };
}
