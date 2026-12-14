/**
 * Colour identity: the five Magic colours in WUBRG order, plus C for a
 * colourless deck. Stored as a string of letters, e.g. "RW" for Boros.
 */
export type ManaColor = 'W' | 'U' | 'B' | 'R' | 'G';
export const MANA_ORDER: ManaColor[] = ['W', 'U', 'B', 'R', 'G'];

export const MANA_NAMES: Record<ManaColor | 'C', string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
  C: 'Colourless',
};

/** Vivid swatch for pips, bands and bar fills. */
export const MANA_HEX: Record<ManaColor | 'C', string> = {
  W: '#e9d9a6',
  U: '#2f7fc8',
  B: '#4a4352',
  R: '#d64545',
  G: '#2e9c5a',
  C: '#9aa0ab',
};

/** Deeper step of each colour, dark enough for white text on a banner. */
export const MANA_DEEP: Record<ManaColor | 'C', string> = {
  W: '#8a7540',
  U: '#1b5296',
  B: '#2b2633',
  R: '#9c2b2b',
  G: '#1e6b3e',
  C: '#5b616b',
};

/** Keeps known letters only, de-duplicated and in WUBRG order; 'C' stands alone. */
export function normalizeIdentity(input: string): string {
  const letters = new Set(input.toUpperCase().replace(/[^WUBRGC]/g, ''));
  const ordered = MANA_ORDER.filter((c) => letters.has(c)).join('');
  if (ordered !== '') return ordered;
  return letters.has('C') ? 'C' : '';
}

export function identityColors(identity: string): (ManaColor | 'C')[] {
  const id = normalizeIdentity(identity);
  return id === '' ? [] : (id.split('') as (ManaColor | 'C')[]);
}

/** Two-letter guild and three-letter shard names, when the combination has one; otherwise the colour names. */
const NAMES: Record<string, string> = {
  W: 'Mono-white',
  U: 'Mono-blue',
  B: 'Mono-black',
  R: 'Mono-red',
  G: 'Mono-green',
  C: 'Colourless',
  WU: 'Azorius',
  UB: 'Dimir',
  BR: 'Rakdos',
  RG: 'Gruul',
  WG: 'Selesnya',
  WB: 'Orzhov',
  UR: 'Izzet',
  BG: 'Golgari',
  WR: 'Boros',
  UG: 'Simic',
  WUB: 'Esper',
  UBR: 'Grixis',
  BRG: 'Jund',
  WRG: 'Naya',
  WUG: 'Bant',
  WBG: 'Abzan',
  WUR: 'Jeskai',
  UBG: 'Sultai',
  WBR: 'Mardu',
  URG: 'Temur',
  WUBRG: 'Five-colour',
};

export function identityName(identity: string): string {
  const id = normalizeIdentity(identity);
  if (id === '') return '';
  return NAMES[id] ?? id.split('').map((c) => MANA_NAMES[c as ManaColor]).join('-');
}
