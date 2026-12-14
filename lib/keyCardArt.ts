/**
 * Fills in missing key-card art. A deck can arrive without its art URL (an
 * older backup, a device that never looked the card up, a merge that kept a
 * copy saved before the art was chosen); rather than show initials forever,
 * screens ask Scryfall once for each such card and save what comes back.
 *
 * Pure apart from the injected lookup and save, so it is unit-tested; the
 * screens pass `lookupCard` and `setDeckArt`. Names that return nothing are
 * remembered for the rest of the session so an unknown card is asked about
 * once, not on every focus.
 */
import type { Deck } from './types';

type ArtDeck = Pick<Deck, 'id' | 'key_card' | 'key_card_image'>;
type Lookup = (name: string) => Promise<{ artCrop: string } | null>;
type Save = (id: number, image: string) => Promise<void>;

/** Decks that name a key card but have no art for it yet. */
export function decksMissingArt<T extends ArtDeck>(decks: readonly T[]): T[] {
  return decks.filter((d) => d.key_card.trim() !== '' && d.key_card_image === '');
}

/**
 * Looks up art for every deck in `decks` that lacks it, saving each hit.
 * Returns how many decks gained art. Fails soft: a lookup that throws or
 * finds nothing changes nothing. `skip` holds card names already found to
 * have no art (updated in place).
 */
export async function fillMissingArt(decks: readonly ArtDeck[], lookup: Lookup, save: Save, skip: Set<string> = new Set()): Promise<number> {
  let filled = 0;
  for (const deck of decksMissingArt(decks)) {
    const name = deck.key_card.trim();
    const key = name.toLowerCase();
    if (skip.has(key)) continue;
    let card: { artCrop: string } | null;
    try {
      card = await lookup(name);
    } catch {
      continue; // the request failed; try again on a later visit
    }
    if (!card || card.artCrop === '') {
      skip.add(key); // Scryfall answered and knows no art for this name
      continue;
    }
    await save(deck.id, card.artCrop);
    filled += 1;
  }
  return filled;
}
