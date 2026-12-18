// Scoped queries for the results screens, so a record such as "1-0 · 1 match"
// is looked for inside the right tile, card or list item. A title can appear
// more than once on a screen (a tab label, a tile label and a section title
// can all read "Matches"), so every candidate is tried.
import { screen, within } from './harness';

type Instance = ReturnType<typeof screen.getByText>;

function ancestorHolding(start: Instance, inside: string | RegExp): Instance | null {
  let node: Instance | null = start;
  while (node && within(node).queryAllByText(inside).length === 0) node = node.parent;
  return node;
}

/** Queries scoped to the smallest ancestor of `title` that also holds `inside`: a stat tile or a card with its own title. */
export function cardOf(title: string, inside: string | RegExp) {
  for (const candidate of screen.getAllByText(title)) {
    const node = ancestorHolding(candidate, inside);
    if (node) return within(node);
  }
  throw new Error(`No "${title}" has an ancestor holding ${String(inside)}`);
}

/** The stat tile with this label: the tile is the first ancestor that also holds the tile's record or "draws excluded" / "W-L-D" line. */
export function tile(label: string) {
  for (const candidate of screen.getAllByText(label)) {
    // Climb to the smallest container with more than one text in it: the tile itself.
    let node: Instance | null = candidate;
    while (node && within(node).queryAllByText(/./).length < 2) node = node.parent;
    if (node && within(node).queryAllByText(/^(draws excluded|W-L-D|\d+-\d+(-\d+)?)$/).length >= 1 && within(node).queryAllByText(/./).length <= 3) return within(node);
  }
  throw new Error(`No stat tile labelled "${label}"`);
}

/**
 * Queries scoped to the card or list that follows a section title (the title
 * and its card are siblings): the nearest following sibling, at any level,
 * that holds `inside`.
 */
export function sectionOf(title: string, inside: string | RegExp) {
  for (const candidate of screen.getAllByText(title)) {
    let node: Instance | null = candidate;
    while (node && node.parent) {
      const siblings = node.parent.children;
      const next = siblings[siblings.indexOf(node) + 1];
      if (next && typeof next !== 'string' && within(next).queryAllByText(inside).length > 0) return within(next);
      node = node.parent;
    }
  }
  throw new Error(`No section after "${title}" holds ${String(inside)}`);
}

/** The pressable list item or row that holds this element. */
export function itemOf(el: Instance) {
  let node = el;
  while (node.parent && node.props.accessibilityRole !== 'button') node = node.parent;
  return within(node);
}
