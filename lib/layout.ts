/**
 * Responsive breakpoints. Phones are "compact", tablets and narrow desktop
 * windows "medium", and anything wider than 1024 points "wide". Screens use
 * these to switch from a single stacked column to grids and side-by-side
 * panes instead of merely stretching the phone layout.
 */
export type BreakpointSize = 'compact' | 'medium' | 'wide';

export type Breakpoint = {
  width: number;
  size: BreakpointSize;
  compact: boolean;
  medium: boolean;
  wide: boolean;
};

export const MEDIUM_MIN = 700;
export const WIDE_MIN = 1024;

export function breakpointFor(width: number): Breakpoint {
  const size: BreakpointSize = width >= WIDE_MIN ? 'wide' : width >= MEDIUM_MIN ? 'medium' : 'compact';
  return { width, size, compact: size === 'compact', medium: size === 'medium', wide: size === 'wide' };
}

/** How many columns of at least `min` points fit in `width`, with `gap` between them. */
export function columnsFor(width: number, min: number, gap: number): number {
  if (width <= 0) return 1;
  return Math.max(1, Math.floor((width + gap) / (min + gap)));
}
