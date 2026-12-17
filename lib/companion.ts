/**
 * Companions: a card with the Companion keyword in the sideboard may start
 * the game outside it if every card in the main deck follows its rule. This
 * finds the companions in a sideboard and checks each rule against the main
 * deck using cached card data. Pure; cards without data are counted as
 * unchecked rather than guessed.
 */
import { deckSizeRule } from './deckRules';
import type { CardLookup } from './deckStats';
import type { ParsedCard } from './links';
import { normalizeKey } from './analytics';
import type { CardData } from './cardData';

export type CompanionStatus =
  /** Every main-deck card is known and follows the rule. */
  | 'ok'
  /** At least one card breaks the rule. */
  | 'broken'
  /** No card breaks it so far, but some cards have no data yet. */
  | 'unchecked'
  /** A companion this app has no rule for. */
  | 'unsupported';

export type CompanionCheck = {
  /** The companion's name as Scryfall spells it. */
  name: string;
  /** Its rule, as a short clause: "every card has an even mana value". */
  rule: string;
  status: CompanionStatus;
  /** Names of the cards that break the rule, in list order, each once. */
  problems: string[];
  /** Main-deck cards (by name) that could not be checked for want of data. */
  unknown: number;
  /** Extra detail for rules about the deck rather than its cards (Yorion). */
  detail?: string;
};

const PERMANENT_TYPES = ['Creature', 'Artifact', 'Enchantment', 'Planeswalker', 'Land', 'Battle'];
const CARD_TYPES = ['Creature', 'Artifact', 'Enchantment', 'Planeswalker', 'Land', 'Battle', 'Instant', 'Sorcery', 'Kindred', 'Tribal'];

/** The front face's type line, which is what deck-building rules look at. */
const front = (typeLine: string) => typeLine.split(' // ')[0];
const hasType = (typeLine: string, type: string) => new RegExp(`\\b${type}\\b`, 'i').test(front(typeLine).split('—')[0]);
const isLand = (c: CardData) => hasType(c.type_line, 'Land');
const isPermanent = (c: CardData) => PERMANENT_TYPES.some((t) => hasType(c.type_line, t));
const cardTypes = (c: CardData) => CARD_TYPES.filter((t) => hasType(c.type_line, t));
const subtypes = (typeLine: string) => (front(typeLine).split('—')[1] ?? '').trim().split(/\s+/).filter((s) => s !== '');

/** Keywords that are activated abilities (for Zirda); keyword actions such as morph are special actions, not these. */
const ACTIVATED_KEYWORDS = ['equip', 'cycling', 'crew', 'level up', 'reconfigure', 'outlast', 'ninjutsu', 'commander ninjutsu', 'transfigure', 'transmute', 'unearth', 'scavenge', 'channel', 'forecast', 'embalm', 'eternalize', 'fortify', 'reinforce', 'boast', 'encore', 'adapt', 'monstrosity', 'bloodrush', 'basic landcycling', 'landcycling', 'plainscycling', 'islandcycling', 'swampcycling', 'mountaincycling', 'forestcycling', 'slivercycling', 'wizardcycling', 'typecycling', 'squad', 'craft', 'exhaust'];

/** Whether a card has an activated ability: an activated keyword, or a "cost: effect" line in its text. */
export function hasActivatedAbility(card: CardData): boolean {
  if (card.keywords.some((k) => ACTIVATED_KEYWORDS.includes(k.toLowerCase()))) return true;
  // A "cost: effect" line (reminder text counts: a basic land's mana ability lives there); costs are short and hold no full stop.
  return card.oracle_text.split('\n').some((line) => /^[^.:]{1,80}:\s/.test(line.replace(/[()]/g, '').trim()));
}

/** Whether a mana cost has two of the same symbol in any one face ("{R}{R}", "{X}{X}"; "{1}{R} // {W}" is fine). */
export function repeatsManaSymbol(manaCost: string): boolean {
  return manaCost.split(' // ').some((face) => {
    const seen = new Set<string>();
    for (const sym of face.match(/\{[^}]+\}/g) ?? []) {
      if (seen.has(sym)) return true;
      seen.add(sym);
    }
    return false;
  });
}

type Rule = {
  rule: string;
  /** Whether one card follows the rule; undefined when the rule is about the deck as a whole. */
  card?: (c: CardData) => boolean;
  /** A check of the whole deck, for rules that are not per card; returns the problems and a detail line. */
  deck?: (known: { card: CardData; quantity: number }[], main: ParsedCard[], format: string) => { problems: string[]; detail?: string };
};

const even = (n: number) => Math.round(n) % 2 === 0;

const RULES: Record<string, Rule> = {
  'gyruda, doom of depths': { rule: 'every card has an even mana value', card: (c) => even(c.mana_value) },
  'jegantha, the wellspring': { rule: 'no card has two of the same mana symbol in its cost', card: (c) => !repeatsManaSymbol(c.mana_cost) },
  'kaheera, the orphanguard': {
    rule: 'every creature card is a Cat, Elemental, Nightmare, Dinosaur or Beast',
    card: (c) => !hasType(c.type_line, 'Creature') || subtypes(c.type_line).some((s) => ['Cat', 'Elemental', 'Nightmare', 'Dinosaur', 'Beast'].includes(s)),
  },
  'keruga, the macrosage': { rule: 'every nonland card has mana value 3 or more', card: (c) => isLand(c) || c.mana_value >= 3 },
  'lurrus of the dream-den': { rule: 'every permanent card has mana value 2 or less', card: (c) => !isPermanent(c) || c.mana_value <= 2 },
  'lutri, the otterthief': {
    rule: 'no two nonland cards share a name',
    deck: (known) => ({ problems: known.filter((k) => !isLand(k.card) && k.quantity > 1 && !/any number of cards named/i.test(k.card.oracle_text)).map((k) => k.card.name) }),
  },
  'obosh, the preypiercer': { rule: 'every nonland card has an odd mana value', card: (c) => isLand(c) || !even(c.mana_value) },
  'umori, the collector': {
    rule: 'every nonland card shares a card type',
    deck: (known) => {
      const nonland = known.filter((k) => !isLand(k.card));
      if (nonland.length === 0) return { problems: [] };
      const tally = new Map<string, number>();
      for (const k of nonland) for (const t of cardTypes(k.card)) tally.set(t, (tally.get(t) ?? 0) + 1);
      const common = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!common || common[1] === nonland.length) return { problems: [] };
      return { problems: nonland.filter((k) => !cardTypes(k.card).includes(common[0])).map((k) => k.card.name), detail: `most are ${common[0].toLowerCase()}s` };
    },
  },
  'yorion, sky nomad': {
    rule: 'the main deck has at least 20 cards more than the minimum',
    deck: (_known, main, format) => {
      const need = deckSizeRule(format).minimum + 20;
      const count = main.reduce((n, c) => n + c.quantity, 0);
      return { problems: [], detail: count >= need ? `${count} cards` : `${count} cards, needs ${need}` };
    },
  },
  'zirda, the dawnwaker': { rule: 'every permanent card has an activated ability', card: (c) => !isPermanent(c) || hasActivatedAbility(c) },
};

/** The cards in a list that can be companions (those Scryfall marks with the Companion keyword), each once. */
export function findCompanions(cards: ParsedCard[], lookup: CardLookup): CardData[] {
  const out: CardData[] = [];
  for (const c of cards) {
    const data = lookup(c.name);
    if (data && data.keywords.some((k) => k.toLowerCase() === 'companion') && !out.some((o) => o.name === data.name)) out.push(data);
  }
  return out;
}

/** Checks one companion's rule against the main deck. */
export function checkCompanion(companion: CardData, main: ParsedCard[], lookup: CardLookup, format: string): CompanionCheck {
  const spec = RULES[normalizeKey(companion.name)];
  if (!spec) return { name: companion.name, rule: 'a rule this app does not know', status: 'unsupported', problems: [], unknown: 0 };
  const known: { card: CardData; quantity: number }[] = [];
  let unknown = 0;
  for (const c of main) {
    const data = lookup(c.name);
    if (data) known.push({ card: data, quantity: c.quantity });
    else unknown += 1;
  }
  let problems: string[] = [];
  let detail: string | undefined;
  if (spec.card) {
    for (const k of known) if (!spec.card(k.card) && !problems.includes(k.card.name)) problems.push(k.card.name);
  } else if (spec.deck) {
    const res = spec.deck(known, main, format);
    problems = res.problems;
    detail = res.detail;
  }
  const brokenByDeck = detail !== undefined && /needs/.test(detail);
  const status: CompanionStatus = problems.length > 0 || brokenByDeck ? 'broken' : unknown > 0 ? 'unchecked' : 'ok';
  return { name: companion.name, rule: spec.rule, status, problems, unknown, ...(detail !== undefined ? { detail } : {}) };
}

/** Every companion in the sideboard, checked against the main deck. */
export function companionChecks(list: { main: ParsedCard[]; sideboard: ParsedCard[] }, lookup: CardLookup, format: string): CompanionCheck[] {
  return findCompanions(list.sideboard, lookup).map((c) => checkCompanion(c, list.main, lookup, format));
}

/** One line about a check, for the deck list and the editor. */
export function describeCompanionCheck(check: CompanionCheck): string {
  const tail = check.detail ? ` (${check.detail})` : '';
  switch (check.status) {
    case 'ok':
      return `${check.name} can be your companion: ${check.rule}${tail}.`;
    case 'broken':
      return check.problems.length > 0
        ? `${check.name} can't be your companion: ${check.rule}, but not ${check.problems.join(', ')}${tail}.`
        : `${check.name} can't be your companion: ${check.rule}${tail}.`;
    case 'unchecked':
      return `${check.name}: companion rule not checked yet (${check.unknown} ${check.unknown === 1 ? 'card' : 'cards'} not looked up).`;
    default:
      return `${check.name} has a companion rule this app can't check.`;
  }
}
