import type { SQLiteDatabase } from 'expo-sqlite';
import { legacyEventId } from './events';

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
  if (current < 3) {
    // Sync support: device-independent ids, modification times and tombstones.
    for (const table of ['decks', 'deck_versions', 'sideboard_guide_entries', 'matches']) {
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN uid TEXT NOT NULL DEFAULT ''`);
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''`);
      await db.execAsync(`UPDATE ${table} SET uid = lower(hex(randomblob(16))) WHERE uid = ''`);
      await db.execAsync(`UPDATE ${table} SET updated_at = created_at WHERE updated_at = ''`);
      await db.execAsync(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_uid ON ${table}(uid)`);
    }
    await db.execAsync(`CREATE TABLE IF NOT EXISTS tombstones (
      uid TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      deleted_at TEXT NOT NULL
    )`);
    await db.execAsync('PRAGMA user_version = 3');
  }
  if (current < 4) {
    await db.execAsync("ALTER TABLE decks ADD COLUMN archetype TEXT NOT NULL DEFAULT ''");
    await db.execAsync('PRAGMA user_version = 4');
  }
  if (current < 5) {
    // Minor versions (v1.1): the old UNIQUE (deck_id, version_number) has to go,
    // which in SQLite means rebuilding the table. Foreign keys are switched off
    // so dropping the old table does not cascade into matches and guides.
    await db.execAsync('PRAGMA foreign_keys = OFF;');
    await db.execAsync(`
      CREATE TABLE deck_versions_v5 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        minor_number INTEGER NOT NULL DEFAULT 0,
        label TEXT NOT NULL DEFAULT '',
        moxfield_url TEXT NOT NULL DEFAULT '',
        decklist TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        uid TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT '',
        UNIQUE (deck_id, version_number, minor_number)
      );
      INSERT INTO deck_versions_v5 (id, deck_id, version_number, minor_number, label, moxfield_url, decklist, notes, created_at, uid, updated_at)
        SELECT id, deck_id, version_number, 0, label, moxfield_url, decklist, notes, created_at, uid, updated_at FROM deck_versions;
      DROP TABLE deck_versions;
      ALTER TABLE deck_versions_v5 RENAME TO deck_versions;
      CREATE INDEX IF NOT EXISTS idx_versions_deck ON deck_versions(deck_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_deck_versions_uid ON deck_versions(uid);
    `);
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.execAsync('PRAGMA user_version = 5');
  }
  if (current < 6) {
    // Per-game notes; the original notes column stays as general match notes.
    for (const col of ['game1_notes', 'game2_notes', 'game3_notes']) {
      await db.execAsync(`ALTER TABLE matches ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
    }
    await db.execAsync('PRAGMA user_version = 6');
  }
  if (current < 7) {
    // Colour identity (WUBRG letters, or C for colourless) and a key card with its art.
    await db.execAsync("ALTER TABLE decks ADD COLUMN colors TEXT NOT NULL DEFAULT ''");
    await db.execAsync("ALTER TABLE decks ADD COLUMN key_card TEXT NOT NULL DEFAULT ''");
    await db.execAsync("ALTER TABLE decks ADD COLUMN key_card_image TEXT NOT NULL DEFAULT ''");
    await db.execAsync('PRAGMA user_version = 7');
  }
  if (current < 8) {
    // An "played on Magic Online" flag that was withdrawn the same day; the column stays (migrations are
    // forward-only) but nothing reads or writes it.
    await db.execAsync('ALTER TABLE matches ADD COLUMN mtgo INTEGER NOT NULL DEFAULT 0');
    await db.execAsync('PRAGMA user_version = 8');
  }
  if (current < 9) {
    // Events get an identity of their own: the id of the event a match belongs to. Existing matches are
    // keyed the way they were grouped before (name + day, casual play by name), deterministically, so
    // every device derives the same ids without pushing a change.
    await db.execAsync("ALTER TABLE matches ADD COLUMN event_uid TEXT NOT NULL DEFAULT ''");
    const rows = await db.getAllAsync<{ id: number; event: string; played_at: string }>(
      "SELECT id, event, played_at FROM matches WHERE trim(event) <> ''"
    );
    for (const r of rows) {
      await db.runAsync('UPDATE matches SET event_uid = ? WHERE id = ?', legacyEventId(r.event, r.played_at), r.id);
    }
    await db.execAsync('PRAGMA user_version = 9');
  }
  if (current < 10) {
    // A local cache of Scryfall card data (type, cost, legality, price, picture) keyed by the name as
    // written in a list. Not synced and not in backups: it is refetched when missing.
    await db.execAsync(`CREATE TABLE IF NOT EXISTS cards (
      name_key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type_line TEXT NOT NULL DEFAULT '',
      mana_cost TEXT NOT NULL DEFAULT '',
      mana_value REAL NOT NULL DEFAULT 0,
      colors TEXT NOT NULL DEFAULT '',
      color_identity TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '[]',
      oracle_text TEXT NOT NULL DEFAULT '',
      legalities TEXT NOT NULL DEFAULT '{}',
      price_usd TEXT NOT NULL DEFAULT '',
      image_small TEXT NOT NULL DEFAULT '',
      image_normal TEXT NOT NULL DEFAULT '',
      fetched_at TEXT NOT NULL
    )`);
    await db.execAsync('PRAGMA user_version = 10');
  }
  if (current < 11) {
    // The card cache no longer keeps prices. It is only a cache, so the table is rebuilt and refilled on use.
    await db.execAsync('DROP TABLE IF EXISTS cards');
    await db.execAsync(`CREATE TABLE cards (
      name_key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type_line TEXT NOT NULL DEFAULT '',
      mana_cost TEXT NOT NULL DEFAULT '',
      mana_value REAL NOT NULL DEFAULT 0,
      colors TEXT NOT NULL DEFAULT '',
      color_identity TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '[]',
      oracle_text TEXT NOT NULL DEFAULT '',
      legalities TEXT NOT NULL DEFAULT '{}',
      image_small TEXT NOT NULL DEFAULT '',
      image_normal TEXT NOT NULL DEFAULT '',
      fetched_at TEXT NOT NULL
    )`);
    await db.execAsync('PRAGMA user_version = 11');
  }
}
