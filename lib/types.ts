/** Columns every synced table has. `uid` is stable across devices; `id` is local only. */
export type Synced = {
  id: number;
  uid: string;
  created_at: string;
  updated_at: string;
};

export type Deck = Synced & {
  name: string;
  format: string;
  archetype: string;
  notes: string;
  /** Colour identity as WUBRG letters in that order, 'C' for colourless, '' when not set. */
  colors: string;
  /** A card that stands for the deck, and the art-crop image URL looked up for it. */
  key_card: string;
  key_card_image: string;
};

export type DeckSummary = Deck & {
  version_count: number;
  match_count: number;
  match_wins: number;
  match_losses: number;
  match_draws: number;
  latest_version_number: number | null;
  latest_minor_number: number | null;
  latest_version_label: string | null;
  /** Matches logged with the latest version only. */
  latest_match_count: number;
  latest_match_wins: number;
  latest_match_losses: number;
  latest_match_draws: number;
  /** Date of the most recent match, or null when none is logged. */
  last_played: string | null;
};

export type DeckVersion = Synced & {
  deck_id: number;
  /** Major number; shown as v2 or, with a minor number, v2.1. */
  version_number: number;
  minor_number: number;
  label: string;
  moxfield_url: string;
  decklist: string;
  notes: string;
};

export type DeckVersionSummary = DeckVersion & {
  match_count: number;
  guide_count: number;
};

export type SideboardGuideEntry = Synced & {
  version_id: number;
  opponent_deck: string;
  cards_in: string;
  cards_out: string;
  notes: string;
};

export type SideboardGuideEntryWithContext = SideboardGuideEntry & {
  deck_id: number;
  deck_name: string;
  version_number: number;
  minor_number: number;
  version_label: string;
};

/** Who went first in game 1. Empty when not recorded. */
export type PlayDraw = 'play' | 'draw' | '';

export type Match = Synced & {
  deck_id: number;
  version_id: number;
  opponent_name: string;
  event: string;
  /** Id of the event this match belongs to ('' when it has no event; see lib/events.ts). */
  event_uid: string;
  opponent_deck: string;
  game_wins: number;
  game_losses: number;
  game_draws: number;
  play_draw: PlayDraw;
  /** General notes about the match; per-game notes live in game1_notes..game3_notes. */
  notes: string;
  game1_notes: string;
  game2_notes: string;
  game3_notes: string;
  sideboarded: string;
  played_at: string;
};

export type TombstoneKind = 'deck' | 'version' | 'guide' | 'match';
export type Tombstone = { uid: string; kind: TombstoneKind; deleted_at: string };

export type MatchWithContext = Match & {
  deck_name: string;
  version_number: number;
  minor_number: number;
  version_label: string;
};

export type DeckInput = Pick<Deck, 'name' | 'format' | 'archetype' | 'notes' | 'colors' | 'key_card' | 'key_card_image'>;
export type VersionInput = Pick<DeckVersion, 'label' | 'moxfield_url' | 'decklist' | 'notes'>;
export type GuideEntryInput = Pick<SideboardGuideEntry, 'opponent_deck' | 'cards_in' | 'cards_out' | 'notes'>;
export type MatchInput = Pick<
  Match,
  | 'version_id'
  | 'opponent_name'
  | 'event'
  | 'event_uid'
  | 'opponent_deck'
  | 'game_wins'
  | 'game_losses'
  | 'game_draws'
  | 'play_draw'
  | 'notes'
  | 'game1_notes'
  | 'game2_notes'
  | 'game3_notes'
  | 'sideboarded'
  | 'played_at'
>;

/** What one opponent has played before, for the match form. */
export type OpponentDeckHistory = {
  opponent_deck: string;
  matches: number;
  wins: number;
  losses: number;
  last_played: string;
};

export type SuggestionField = 'opponent_name' | 'event' | 'opponent_deck';
/** Deck-level fields with autocomplete: previous entries plus the built-in list in lib/deckOptions.ts. */
export type DeckSuggestionField = 'format' | 'archetype';
