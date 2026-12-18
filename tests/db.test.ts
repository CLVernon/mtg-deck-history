import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '../lib/db';
import { openMigratedDatabase, openTestDatabase, type TestDatabase } from './sqlite';

const LATEST_USER_VERSION = 11;
const TABLES = ['cards', 'deck_versions', 'decks', 'matches', 'sideboard_guide_entries', 'tombstones'];
const INDEXES = [
  'idx_deck_versions_uid',
  'idx_decks_uid',
  'idx_guide_version',
  'idx_matches_deck',
  'idx_matches_opponent',
  'idx_matches_opponent_deck',
  'idx_matches_uid',
  'idx_matches_version',
  'idx_sideboard_guide_entries_uid',
  'idx_versions_deck',
];

/** The very first schema, as shipped (copied from lib/db.ts so a change there is noticed here). */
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

const userVersion = (db: TestDatabase) => (db.raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
const names = (db: TestDatabase, type: 'table' | 'index') =>
  (db.raw.prepare(`SELECT name FROM sqlite_master WHERE type = ? AND name NOT LIKE 'sqlite_%' ORDER BY name`).all(type) as { name: string }[]).map((r) => r.name);
const columns = (db: TestDatabase, table: string) => (db.raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name);
/** node:sqlite hands back null-prototype objects; plain copies compare with deepEqual. */
const row = <T>(db: TestDatabase, sql: string, ...params: (string | number)[]) => ({ ...(db.raw.prepare(sql).get(...params) as T) });
const all = (db: TestDatabase, sql: string) => (db.raw.prepare(sql).all() as object[]).map((r) => ({ ...r }));

/** A database still on the first schema with a deck, its v1, a guide entry and three matches in the v1 shape. */
function openV1Database(): TestDatabase {
  const db = openTestDatabase();
  db.raw.exec(SCHEMA_V1);
  db.raw.exec('PRAGMA user_version = 1');
  db.raw.prepare("INSERT INTO decks (id, name, format, notes, created_at) VALUES (1, 'Boros Energy', 'Modern', 'old notes', '2025-01-01T00:00:00.000Z')").run();
  db.raw.prepare("INSERT INTO deck_versions (id, deck_id, version_number, label, created_at) VALUES (1, 1, 1, 'RCQ list', '2025-01-01T00:00:00.000Z')").run();
  db.raw.prepare("INSERT INTO deck_versions (id, deck_id, version_number, label, created_at) VALUES (2, 1, 2, 'Post-ban', '2025-02-01T00:00:00.000Z')").run();
  db.raw
    .prepare("INSERT INTO sideboard_guide_entries (id, version_id, opponent_deck, cards_in, cards_out, created_at) VALUES (1, 1, 'Amulet Titan', '+2 Blood Moon', '-2 Mountain', '2025-01-02T00:00:00.000Z')")
    .run();
  const match = db.raw.prepare(
    'INSERT INTO matches (id, deck_id, version_id, opponent_name, event, opponent_deck, game_wins, game_losses, played_at, created_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  match.run(1, 1, 'Alice', 'FNM', 'Amulet Titan', 2, 0, '2025-01-03', '2025-01-03T20:00:00.000Z');
  match.run(2, 2, 'Bob', 'Casual Modern night', 'Burn', 1, 2, '2025-02-03', '2025-02-03T20:00:00.000Z');
  match.run(3, 2, 'Carol', '', 'Tron', 2, 1, '2025-02-04', '2025-02-04T20:00:00.000Z');
  return db;
}

describe('migrateDatabase on a fresh database', () => {
  it('ends at the latest user_version with every table and index', async () => {
    const db = await openMigratedDatabase();
    assert.equal(userVersion(db), LATEST_USER_VERSION);
    assert.deepEqual(names(db, 'table'), TABLES);
    assert.deepEqual(names(db, 'index'), INDEXES);
  });

  it('gives each synced table uid and updated_at columns with a unique index on uid', async () => {
    const db = await openMigratedDatabase();
    for (const table of ['decks', 'deck_versions', 'sideboard_guide_entries', 'matches']) {
      const cols = columns(db, table);
      assert.ok(cols.includes('uid'), `${table} has uid`);
      assert.ok(cols.includes('updated_at'), `${table} has updated_at`);
      const index = row<{ sql: string }>(db, "SELECT sql FROM sqlite_master WHERE name = ?", `idx_${table}_uid`);
      assert.match(index.sql, /UNIQUE/);
    }
  });

  it('has the full set of columns each screen writes', async () => {
    const db = await openMigratedDatabase();
    assert.deepEqual(columns(db, 'decks'), ['id', 'name', 'format', 'notes', 'created_at', 'uid', 'updated_at', 'archetype', 'colors', 'key_card', 'key_card_image']);
    assert.deepEqual(columns(db, 'deck_versions'), ['id', 'deck_id', 'version_number', 'minor_number', 'label', 'moxfield_url', 'decklist', 'notes', 'created_at', 'uid', 'updated_at']);
    assert.deepEqual(columns(db, 'sideboard_guide_entries'), ['id', 'version_id', 'opponent_deck', 'cards_in', 'cards_out', 'notes', 'created_at', 'uid', 'updated_at']);
    assert.deepEqual(columns(db, 'matches'), [
      'id', 'deck_id', 'version_id', 'opponent_name', 'event', 'opponent_deck', 'game_wins', 'game_losses', 'game_draws', 'notes', 'sideboarded', 'played_at', 'created_at',
      'play_draw', 'uid', 'updated_at', 'game1_notes', 'game2_notes', 'game3_notes', 'mtgo', 'event_uid',
    ]);
    assert.deepEqual(columns(db, 'tombstones'), ['uid', 'kind', 'deleted_at']);
    assert.deepEqual(columns(db, 'cards'), [
      'name_key', 'name', 'type_line', 'mana_cost', 'mana_value', 'colors', 'color_identity', 'keywords', 'oracle_text', 'legalities', 'image_small', 'image_normal', 'fetched_at',
    ]);
  });

  it('turns foreign keys on', async () => {
    const db = await openMigratedDatabase();
    assert.equal(row<{ foreign_keys: number }>(db, 'PRAGMA foreign_keys').foreign_keys, 1);
    assert.throws(() => db.raw.prepare("INSERT INTO deck_versions (deck_id, version_number, uid) VALUES (999, 1, 'x')").run(), /FOREIGN KEY/);
  });

  it('is a no-op when run a second time', async () => {
    const db = await openMigratedDatabase();
    db.raw.prepare("INSERT INTO decks (uid, name, created_at, updated_at) VALUES ('d1', 'Kept', 'now', 'now')").run();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(userVersion(db), LATEST_USER_VERSION);
    assert.deepEqual(names(db, 'table'), TABLES);
    assert.deepEqual(names(db, 'index'), INDEXES);
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM decks').n, 1);
  });
});

describe('migrateDatabase from the original v1 schema', () => {
  it('reaches the latest version and keeps every row', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(userVersion(db), LATEST_USER_VERSION);
    assert.deepEqual(names(db, 'table'), TABLES);
    assert.deepEqual(names(db, 'index'), INDEXES);
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM decks').n, 1);
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM deck_versions').n, 2);
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM sideboard_guide_entries').n, 1);
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM matches').n, 3);
  });

  it('v2: matches get an empty play_draw', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(row<{ play_draw: string }>(db, 'SELECT play_draw FROM matches WHERE id = 1').play_draw, '');
  });

  it('v3: every row gets a distinct 32-hex uid, updated_at = created_at, and a tombstones table', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const uids: string[] = [];
    for (const table of ['decks', 'deck_versions', 'sideboard_guide_entries', 'matches']) {
      const rows = db.raw.prepare(`SELECT uid, created_at, updated_at FROM ${table}`).all() as { uid: string; created_at: string; updated_at: string }[];
      for (const r of rows) {
        assert.match(r.uid, /^[0-9a-f]{32}$/, `${table} uid`);
        assert.equal(r.updated_at, r.created_at, `${table} updated_at`);
        uids.push(r.uid);
      }
    }
    assert.equal(new Set(uids).size, uids.length, 'uids are unique');
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM tombstones').n, 0);
  });

  it('v4: decks get an empty archetype', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(row<{ archetype: string }>(db, 'SELECT archetype FROM decks WHERE id = 1').archetype, '');
  });

  it('v5: versions keep their ids and get minor_number 0, and a minor version of the same major can be added', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const versions = all(db, 'SELECT id, deck_id, version_number, minor_number, label FROM deck_versions ORDER BY id');
    assert.deepEqual(versions, [
      { id: 1, deck_id: 1, version_number: 1, minor_number: 0, label: 'RCQ list' },
      { id: 2, deck_id: 1, version_number: 2, minor_number: 0, label: 'Post-ban' },
    ]);
    // The old UNIQUE (deck_id, version_number) is gone...
    db.raw.prepare("INSERT INTO deck_versions (deck_id, version_number, minor_number, uid, updated_at) VALUES (1, 2, 1, 'v21', 'now')").run();
    // ...but the triple is still unique.
    assert.throws(() => db.raw.prepare("INSERT INTO deck_versions (deck_id, version_number, minor_number, uid, updated_at) VALUES (1, 2, 1, 'dup', 'now')").run(), /UNIQUE/);
    // Matches and guide entries still point at the rebuilt versions.
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM matches m JOIN deck_versions v ON v.id = m.version_id').n, 3);
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM sideboard_guide_entries g JOIN deck_versions v ON v.id = g.version_id').n, 1);
    assert.equal(row<{ foreign_keys: number }>(db, 'PRAGMA foreign_keys').foreign_keys, 1, 'foreign keys are back on after the rebuild');
  });

  it('v6: matches get empty per-game notes and keep their match notes', async () => {
    const db = openV1Database();
    db.raw.prepare("UPDATE matches SET notes = 'close one' WHERE id = 1").run();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const m = row<{ notes: string; game1_notes: string; game2_notes: string; game3_notes: string }>(db, 'SELECT notes, game1_notes, game2_notes, game3_notes FROM matches WHERE id = 1');
    assert.deepEqual(m, { notes: 'close one', game1_notes: '', game2_notes: '', game3_notes: '' });
  });

  it('v7: decks get empty colours, key card and key card image', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const d = row<{ colors: string; key_card: string; key_card_image: string }>(db, 'SELECT colors, key_card, key_card_image FROM decks WHERE id = 1');
    assert.deepEqual(d, { colors: '', key_card: '', key_card_image: '' });
  });

  it('v8: the withdrawn mtgo flag exists and defaults to 0', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(row<{ mtgo: number }>(db, 'SELECT mtgo FROM matches WHERE id = 1').mtgo, 0);
  });

  it('v9: event_uid is derived from name + day, from the name alone for casual play, and stays empty without an event', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const ids = all(db, 'SELECT id, event_uid FROM matches ORDER BY id');
    assert.deepEqual(ids, [
      { id: 1, event_uid: 'fnm|2025-01-03' },
      { id: 2, event_uid: 'casual modern night' },
      { id: 3, event_uid: '' },
    ]);
  });

  it('v9: two matches of one event on one day share an id, so the Events tab groups them', async () => {
    const db = openV1Database();
    db.raw.prepare("INSERT INTO matches (id, deck_id, version_id, opponent_name, event, played_at) VALUES (4, 1, 1, 'Dan', '  fnm ', '2025-01-03')").run();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(row<{ event_uid: string }>(db, 'SELECT event_uid FROM matches WHERE id = 4').event_uid, 'fnm|2025-01-03');
  });

  it('v10/v11: the cards cache exists without a price column', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const cols = columns(db, 'cards');
    assert.ok(cols.includes('name_key'));
    assert.ok(cols.includes('legalities'));
    assert.ok(!cols.includes('price_usd'));
  });

  it('v11: a v10 cards table with prices is rebuilt empty', async () => {
    const db = openTestDatabase();
    db.raw.exec(SCHEMA_V1);
    db.raw.exec(`CREATE TABLE cards (
      name_key TEXT PRIMARY KEY, name TEXT NOT NULL, type_line TEXT NOT NULL DEFAULT '', mana_cost TEXT NOT NULL DEFAULT '',
      mana_value REAL NOT NULL DEFAULT 0, colors TEXT NOT NULL DEFAULT '', color_identity TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '[]', oracle_text TEXT NOT NULL DEFAULT '', legalities TEXT NOT NULL DEFAULT '{}',
      price_usd TEXT NOT NULL DEFAULT '', image_small TEXT NOT NULL DEFAULT '', image_normal TEXT NOT NULL DEFAULT '', fetched_at TEXT NOT NULL
    )`);
    db.raw.prepare("INSERT INTO cards (name_key, name, price_usd, fetched_at) VALUES ('lightning bolt', 'Lightning Bolt', '1.00', 'then')").run();
    db.raw.exec('PRAGMA user_version = 10');
    await migrateDatabase(db as unknown as SQLiteDatabase);
    assert.equal(userVersion(db), LATEST_USER_VERSION);
    assert.ok(!columns(db, 'cards').includes('price_usd'));
    assert.equal(row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM cards').n, 0);
  });

  it('the migrated data reads back through the repository', async () => {
    const db = openV1Database();
    await migrateDatabase(db as unknown as SQLiteDatabase);
    const { listDecks, listMatchesForEvent, listVersions } = await import('../lib/repo');
    const app = db as unknown as SQLiteDatabase;
    const decks = await listDecks(app);
    assert.equal(decks.length, 1);
    assert.equal(decks[0].match_count, 3);
    assert.equal(decks[0].latest_version_number, 2);
    assert.equal(decks[0].latest_minor_number, 0);
    assert.equal((await listVersions(app, 1)).map((v) => v.version_number).join(','), '2,1');
    assert.equal((await listMatchesForEvent(app, 'fnm|2025-01-03')).length, 1);
    assert.equal((await listMatchesForEvent(app, 'casual modern night')).length, 1);
  });
});
