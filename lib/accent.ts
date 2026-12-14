/**
 * Every deck gets a stable accent colour derived from its name, so decks are
 * telling apart at a glance in lists and the deck page hero. Gradients are
 * dark enough for white text in both colour schemes.
 */
export type Accent = {
  /** Gradient start and end. */
  from: string;
  to: string;
  /** A tinted surface for chips and badges on the accent. */
  soft: string;
  /** Text colour that reads on `soft`. */
  onSoft: string;
};

type AccentPair = { light: Accent; dark: Accent };

const ACCENTS: AccentPair[] = [
  {
    light: { from: '#4f46e5', to: '#7c3aed', soft: '#e6e4fb', onSoft: '#3730a3' },
    dark: { from: '#4338ca', to: '#6d28d9', soft: '#2a2660', onSoft: '#c7c3ff' },
  },
  {
    light: { from: '#1d6fe0', to: '#0891b2', soft: '#dceafb', onSoft: '#1e4fa3' },
    dark: { from: '#1b5fc0', to: '#0e7490', soft: '#1d3252', onSoft: '#9ec5f7' },
  },
  {
    light: { from: '#0f766e', to: '#047857', soft: '#d6f1ec', onSoft: '#0f5a53' },
    dark: { from: '#0d5f59', to: '#065f46', soft: '#163a36', onSoft: '#8fded2' },
  },
  {
    light: { from: '#15803d', to: '#0d9488', soft: '#dcf2e3', onSoft: '#166534' },
    dark: { from: '#166534', to: '#0f766e', soft: '#163b24', onSoft: '#9bdcb2' },
  },
  {
    light: { from: '#b45309', to: '#c2410c', soft: '#fbe8d5', onSoft: '#8a3d06' },
    dark: { from: '#92400e', to: '#9a3412', soft: '#3f2a14', onSoft: '#f5c28e' },
  },
  {
    light: { from: '#be123c', to: '#c026d3', soft: '#fbe0e9', onSoft: '#9f1239' },
    dark: { from: '#9f1239', to: '#a21caf', soft: '#45192a', onSoft: '#f7a6bf' },
  },
  {
    light: { from: '#6d28d9', to: '#db2777', soft: '#efe3fb', onSoft: '#5b21b6' },
    dark: { from: '#5b21b6', to: '#be185d', soft: '#34204f', onSoft: '#d9bfff' },
  },
  {
    light: { from: '#334155', to: '#0f172a', soft: '#e3e8ef', onSoft: '#1e293b' },
    dark: { from: '#475569', to: '#1e293b', soft: '#2a3341', onSoft: '#cbd5e1' },
  },
];

/** FNV-1a over the trimmed, case-folded name; stable across devices. */
export function accentIndex(name: string): number {
  const key = name.trim().toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % ACCENTS.length;
}

export function accentFor(name: string, scheme: 'light' | 'dark'): Accent {
  return ACCENTS[accentIndex(name)][scheme];
}

/** Up to two letters to stand in for a deck's artwork. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
