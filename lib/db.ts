import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'mtg-deck-history.db';

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS decks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS deck_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  moxfield_url TEXT NOT NULL DEFAULT '',
  decklist TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (deck_id, version_number)
);

CREATE TABLE IF NOT EXISTS sideboard_guide_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version_id INTEGER NOT NULL REFERENCES deck_versions(id) ON DELETE CASCADE,
  opponent_deck TEXT NOT NULL,
  cards_in TEXT NOT NULL DEFAULT '',
  cards_out TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  version_id INTEGER NOT NULL REFERENCES deck_versions(id),
  opponent_name TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL DEFAULT '',
  opponent_deck TEXT NOT NULL DEFAULT '',
  game_wins INTEGER NOT NULL DEFAULT 0,
  game_losses INTEGER NOT NULL DEFAULT 0,
  game_draws INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  sideboarded TEXT NOT NULL DEFAULT '',
  played_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_versions_deck ON deck_versions(deck_id);
CREATE INDEX IF NOT EXISTS idx_guide_version ON sideboard_guide_entries(version_id);
CREATE INDEX IF NOT EXISTS idx_matches_deck ON matches(deck_id);
CREATE INDEX IF NOT EXISTS idx_matches_version ON matches(version_id);
CREATE INDEX IF NOT EXISTS idx_matches_opponent ON matches(opponent_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_matches_opponent_deck ON matches(opponent_deck COLLATE NOCASE);
`;

/**
 * Runs forward-only migrations. Bump `user_version` and append a block for each
 * schema change so existing installs upgrade in place.
 */
export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  if (current < 1) {
    await db.execAsync(SCHEMA_V1);
    await db.execAsync('PRAGMA user_version = 1');
  }
  if (current < 2) {
    // Game 1 play/draw: 'play', 'draw' or '' (not recorded).
    await db.execAsync("ALTER TABLE matches ADD COLUMN play_draw TEXT NOT NULL DEFAULT ''");
    await db.execAsync('PRAGMA user_version = 2');
  }
}
