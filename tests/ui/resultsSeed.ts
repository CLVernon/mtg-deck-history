// Seed helpers shared by the match-logging and results-screen UI tests
// (matchForm, matches, analytics, players, opponentDecks, events). They go
// through lib/repo.ts so the rows are exactly what the app would write.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createMatch } from '../../lib/repo';
import type { DeckInput, MatchInput, VersionInput } from '../../lib/types';

export const DECK: DeckInput = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };

export const LIST = ['4 Lightning Bolt', '4 Thoughtseize', '20 Mountain', '', 'Sideboard', '3 Blood Moon', '2 Rest in Peace', '1 Wear // Tear'].join('\n');

export const VERSION: VersionInput = { label: '', moxfield_url: '', decklist: LIST, notes: '' };

export const EMPTY_MATCH: MatchInput = {
  version_id: 1,
  opponent_name: '',
  event: '',
  event_uid: '',
  opponent_deck: '',
  game_wins: 0,
  game_losses: 0,
  game_draws: 0,
  play_draw: '',
  notes: '',
  game1_notes: '',
  game2_notes: '',
  game3_notes: '',
  sideboarded: '',
  played_at: '2026-12-01',
};

/** Creates the standard deck (v1 with a list) and returns its id. */
export async function seedDeck(db: SQLiteDatabase, deck: DeckInput = DECK, version: VersionInput = VERSION): Promise<number> {
  return createDeck(db, deck, version);
}

/**
 * Logs a match with sensible defaults. `createdAt` pins the row's creation
 * time, which the app uses to order events started on the same day.
 */
export async function seedMatch(db: SQLiteDatabase, deckId: number, input: Partial<MatchInput>, createdAt?: string): Promise<number> {
  const id = await createMatch(db, deckId, { ...EMPTY_MATCH, ...input });
  if (createdAt) await db.runAsync('UPDATE matches SET created_at = ?, updated_at = ? WHERE id = ?', createdAt, createdAt, id);
  return id;
}

/** A 2-0 win, 0-2 loss or 1-1 draw with the given details. */
export function outcome(result: 'W' | 'L' | 'D'): Pick<MatchInput, 'game_wins' | 'game_losses' | 'game_draws'> {
  if (result === 'W') return { game_wins: 2, game_losses: 0, game_draws: 0 };
  if (result === 'L') return { game_wins: 0, game_losses: 2, game_draws: 0 };
  return { game_wins: 1, game_losses: 1, game_draws: 0 };
}
