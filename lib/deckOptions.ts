import type { DeckSuggestionField } from './types';

/** Built-in choices offered in the deck form; anything else can still be typed. */
export const DECK_OPTIONS: Record<DeckSuggestionField, readonly string[]> = {
  format: ['Standard', 'Pioneer', 'Modern', 'Legacy', 'Vintage', 'Pauper', 'Commander', 'Limited', 'Historic', 'Timeless', 'Alchemy'],
  archetype: ['Aggro', 'Midrange', 'Control', 'Combo', 'Tempo', 'Ramp', 'Prison', 'Stax', 'Burn', 'Tribal', 'Reanimator', 'Storm'],
};
