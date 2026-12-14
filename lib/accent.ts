import { MANA_DEEP, MANA_HEX, identityColors } from './mana';

/**
 * A deck's accent: its colour identity when set, otherwise a stable colour
 * derived from its name. Banners use the deep stops (readable with white
 * text); cards and bars use the vivid ones.
 */
export type Accent = {
  /** Vivid gradient stops, at least two. */
  stops: string[];
  /** Darker stops for the banner behind white text. */
  deep: string[];
  /** The first vivid stop, for bar fills and single swatches. */
  from: string;
  /** A tinted surface for chips and badges on the accent. */
  soft: string;
  /** Text colour that reads on `soft`. */
  onSoft: string;
};

type Named = { light: Accent; dark: Accent };

function pair(from: string, to: string, soft: string, onSoft: string): Accent {
  return { stops: [from, to], deep: [from, to], from, soft, onSoft };
}

const NAME_ACCENTS: Named[] = [
  { light: pair('#4f46e5', '#7c3aed', '#e6e4fb', '#3730a3'), dark: pair('#4338ca', '#6d28d9', '#2a2660', '#c7c3ff') },
  { light: pair('#1d6fe0', '#0891b2', '#dceafb', '#1e4fa3'), dark: pair('#1b5fc0', '#0e7490', '#1d3252', '#9ec5f7') },
  { light: pair('#0f766e', '#047857', '#d6f1ec', '#0f5a53'), dark: pair('#0d5f59', '#065f46', '#163a36', '#8fded2') },
  { light: pair('#15803d', '#0d9488', '#dcf2e3', '#166534'), dark: pair('#166534', '#0f766e', '#163b24', '#9bdcb2') },
  { light: pair('#b45309', '#c2410c', '#fbe8d5', '#8a3d06'), dark: pair('#92400e', '#9a3412', '#3f2a14', '#f5c28e') },
  { light: pair('#be123c', '#c026d3', '#fbe0e9', '#9f1239'), dark: pair('#9f1239', '#a21caf', '#45192a', '#f7a6bf') },
  { light: pair('#6d28d9', '#db2777', '#efe3fb', '#5b21b6'), dark: pair('#5b21b6', '#be185d', '#34204f', '#d9bfff') },
  { light: pair('#334155', '#0f172a', '#e3e8ef', '#1e293b'), dark: pair('#475569', '#1e293b', '#2a3341', '#cbd5e1') },
];

/** FNV-1a over the trimmed, case-folded name; stable across devices. */
export function accentIndex(name: string): number {
  const key = name.trim().toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % NAME_ACCENTS.length;
}

export function accentForName(name: string, scheme: 'light' | 'dark'): Accent {
  return NAME_ACCENTS[accentIndex(name)][scheme];
}

/** Soft tints per colour, light and dark surfaces. */
const IDENTITY_SOFT: Record<string, { light: [string, string]; dark: [string, string] }> = {
  W: { light: ['#f7efd6', '#6b5a2a'], dark: ['#3b3422', '#e9d9a6'] },
  U: { light: ['#dceafb', '#1e4fa3'], dark: ['#1d3252', '#9ec5f7'] },
  B: { light: ['#e6e3ea', '#3b3343'], dark: ['#2c2833', '#cfc8d8'] },
  R: { light: ['#fbe0e0', '#9c2b2b'], dark: ['#45201f', '#f3a3a3'] },
  G: { light: ['#dcf2e3', '#166534'], dark: ['#163b24', '#9bdcb2'] },
  C: { light: ['#f1e6d7', '#5a3f26'], dark: ['#3a2d20', '#dcc3a3'] },
};

export function accentForIdentity(identity: string, scheme: 'light' | 'dark'): Accent | null {
  const colors = identityColors(identity);
  if (colors.length === 0) return null;
  const stops = colors.map((c) => MANA_HEX[c]);
  const deep = colors.map((c) => MANA_DEEP[c]);
  if (stops.length === 1) {
    stops.push(MANA_DEEP[colors[0]]);
    deep.push(shade(MANA_DEEP[colors[0]], -0.25));
  }
  const [soft, onSoft] = IDENTITY_SOFT[colors[0]][scheme];
  return { stops, deep, from: stops[0], soft, onSoft };
}

/** Identity first, name as the fallback, so every deck has an accent. */
export function accentFor(deck: { name: string; colors?: string }, scheme: 'light' | 'dark'): Accent {
  return accentForIdentity(deck.colors ?? '', scheme) ?? accentForName(deck.name, scheme);
}

/** Lightens (positive) or darkens (negative) a hex colour by a fraction. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Adds alpha to a hex colour. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Up to two letters to stand in for a deck's artwork. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
