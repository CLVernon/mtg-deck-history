export type Deck = {
  id: number;
  name: string;
  format: string;
  notes: string;
  created_at: string;
};

export type DeckSummary = Deck & {
  version_count: number;
  match_count: number;
  match_wins: number;
  match_losses: number;
  match_draws: number;
  latest_version_number: number | null;
  latest_version_label: string | null;
};

export type DeckVersion = {
  id: number;
  deck_id: number;
  version_number: number;
  label: string;
  moxfield_url: string;
  decklist: string;
  notes: string;
  created_at: string;
};

export type DeckVersionSummary = DeckVersion & {
  match_count: number;
  guide_count: number;
};

export type SideboardGuideEntry = {
  id: number;
  version_id: number;
  opponent_deck: string;
  cards_in: string;
  cards_out: string;
  notes: string;
  created_at: string;
};

export type SideboardGuideEntryWithContext = SideboardGuideEntry & {
  deck_id: number;
  deck_name: string;
  version_number: number;
  version_label: string;
};

/** Who went first in game 1. Empty when not recorded. */
export type PlayDraw = 'play' | 'draw' | '';

export type Match = {
  id: number;
  deck_id: number;
  version_id: number;
  opponent_name: string;
  event: string;
  opponent_deck: string;
  game_wins: number;
  game_losses: number;
  game_draws: number;
  play_draw: PlayDraw;
  notes: string;
  sideboarded: string;
  played_at: string;
  created_at: string;
};

export type MatchWithContext = Match & {
  deck_name: string;
  version_number: number;
  version_label: string;
};

export type DeckInput = Pick<Deck, 'name' | 'format' | 'notes'>;
export type VersionInput = Pick<DeckVersion, 'label' | 'moxfield_url' | 'decklist' | 'notes'>;
export type GuideEntryInput = Pick<SideboardGuideEntry, 'opponent_deck' | 'cards_in' | 'cards_out' | 'notes'>;
export type MatchInput = Pick<
  Match,
  | 'version_id'
  | 'opponent_name'
  | 'event'
  | 'opponent_deck'
  | 'game_wins'
  | 'game_losses'
  | 'game_draws'
  | 'play_draw'
  | 'notes'
  | 'sideboarded'
  | 'played_at'
>;

export type SuggestionField = 'opponent_name' | 'event' | 'opponent_deck';
