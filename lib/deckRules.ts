/**
 * Deck size by format: how many cards a main deck needs and how many a
 * sideboard may hold, for the totals shown while a list is edited (and for
 * companions such as Yorion, which add to the minimum). Unknown formats are
 * treated as 60-card constructed.
 */
export type DeckSizeRule = { minimum: number; sideboardMax: number };

export function deckSizeRule(format: string): DeckSizeRule {
  const f = format.trim().toLowerCase();
  if (f === 'commander' || f === 'edh' || f === 'brawl') return { minimum: f === 'brawl' ? 60 : 100, sideboardMax: 0 };
  if (f === 'limited' || f === 'draft' || f === 'sealed') return { minimum: 40, sideboardMax: Number.POSITIVE_INFINITY };
  return { minimum: 60, sideboardMax: 15 };
}

/** What to say under each list: "60 cards", or what is off ("4 more for 60"; "2 over the sideboard limit of 15"). */
export function describeDeckSize(mainCount: number, sideCount: number, rule: DeckSizeRule): { main: string; mainOk: boolean; side: string; sideOk: boolean } {
  const cards = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;
  const mainOk = mainCount >= rule.minimum;
  const main = mainOk ? cards(mainCount) : `${cards(mainCount)} · ${rule.minimum - mainCount} more for ${rule.minimum}`;
  const sideOk = sideCount <= rule.sideboardMax;
  const side = sideOk
    ? cards(sideCount)
    : rule.sideboardMax === 0
      ? `${cards(sideCount)} · this format has no sideboard`
      : `${cards(sideCount)} · ${sideCount - rule.sideboardMax} over the limit of ${rule.sideboardMax}`;
  return { main, mainOk, side, sideOk };
}
