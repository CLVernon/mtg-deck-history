import type { SQLiteDatabase } from 'expo-sqlite';

import type { PlayDraw, Tombstone, TombstoneKind } from './types';

/**
 * A full copy of the database as plain JSON, keyed by device-independent uids
 * so copies from different devices can be merged. Format 2 replaced the
 * integer-id format 1; format 1 files are still read and upgraded.
 */
export type BackupDeck = {
  uid: string;
  name: string;
  format: string;
  archetype: string;
  notes: string;
  colors: string;
  key_card: string;
  key_card_image: string;
  created_at: string;
  updated_at: string;
};

export type BackupVersion = {
  uid: string;
  deck_uid: string;
  version_number: number;
  minor_number: number;
  label: string;
  moxfield_url: string;
  decklist: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type BackupGuideEntry = {
  uid: string;
  version_uid: string;
  opponent_deck: string;
  cards_in: string;
  cards_out: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type BackupMatch = {
  uid: string;
  deck_uid: string;
  version_uid: string;
  opponent_name: string;
  event: string;
  /** Added in 1.5.3; older files have none and the match falls back to name + day grouping. */
  event_uid: string;
  opponent_deck: string;
  game_wins: number;
  game_losses: number;
  game_draws: number;
  play_draw: PlayDraw;
  notes: string;
  game1_notes: string;
  game2_notes: string;
  game3_notes: string;
  sideboarded: string;
  played_at: string;
  created_at: string;
  updated_at: string;
};

export type Backup = {
  app: 'mtg-deck-history';
  format: 2;
  exported_at: string;
  decks: BackupDeck[];
  deck_versions: BackupVersion[];
  sideboard_guide_entries: BackupGuideEntry[];
  matches: BackupMatch[];
  tombstones: Tombstone[];
};

export const BACKUP_FORMAT = 2;

export async function exportBackup(db: SQLiteDatabase): Promise<Backup> {
  const [decks, deck_versions, sideboard_guide_entries, matches, tombstones] = await Promise.all([
    db.getAllAsync<BackupDeck>('SELECT uid, name, format, archetype, notes, colors, key_card, key_card_image, created_at, updated_at FROM decks ORDER BY id'),
    db.getAllAsync<BackupVersion>(
      `SELECT v.uid, d.uid AS deck_uid, v.version_number, v.minor_number, v.label, v.moxfield_url, v.decklist, v.notes, v.created_at, v.updated_at
       FROM deck_versions v JOIN decks d ON d.id = v.deck_id ORDER BY v.id`
    ),
    db.getAllAsync<BackupGuideEntry>(
      `SELECT g.uid, v.uid AS version_uid, g.opponent_deck, g.cards_in, g.cards_out, g.notes, g.created_at, g.updated_at
       FROM sideboard_guide_entries g JOIN deck_versions v ON v.id = g.version_id ORDER BY g.id`
    ),
    db.getAllAsync<BackupMatch>(
      `SELECT m.uid, d.uid AS deck_uid, v.uid AS version_uid, m.opponent_name, m.event, m.event_uid, m.opponent_deck,
              m.game_wins, m.game_losses, m.game_draws, m.play_draw, m.notes, m.game1_notes, m.game2_notes, m.game3_notes,
              m.sideboarded, m.played_at, m.created_at, m.updated_at
       FROM matches m JOIN decks d ON d.id = m.deck_id JOIN deck_versions v ON v.id = m.version_id ORDER BY m.id`
    ),
    db.getAllAsync<Tombstone>('SELECT uid, kind, deleted_at FROM tombstones ORDER BY uid'),
  ]);
  return {
    app: 'mtg-deck-history',
    format: BACKUP_FORMAT,
    exported_at: new Date().toISOString(),
    decks,
    deck_versions,
    sideboard_guide_entries,
    matches,
    tombstones,
  };
}

export function backupFileName(exportedAt: string): string {
  return `mtg-deck-history-${exportedAt.slice(0, 10)}.json`;
}

export type BackupSummary = { decks: number; versions: number; guideEntries: number; matches: number; exportedAt: string };

export function summarizeBackup(b: Backup): BackupSummary {
  return {
    decks: b.decks.length,
    versions: b.deck_versions.length,
    guideEntries: b.sideboard_guide_entries.length,
    matches: b.matches.length,
    exportedAt: b.exported_at,
  };
}

/**
 * FNV-1a 32-bit hash of the data, independent of row order and `exported_at`,
 * so two devices holding the same data produce the same hash.
 */
export function backupContentHash(b: Backup): string {
  const byUid = <T extends { uid: string }>(rows: T[]) => [...rows].sort((x, y) => (x.uid < y.uid ? -1 : x.uid > y.uid ? 1 : 0));
  const canonical = JSON.stringify({
    decks: byUid(b.decks),
    deck_versions: byUid(b.deck_versions),
    sideboard_guide_entries: byUid(b.sideboard_guide_entries),
    matches: byUid(b.matches),
    tombstones: byUid(b.tombstones),
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// Parsing / validation
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export type ParseBackupOptions = {
  /**
   * Accept a backup that holds only some rows (a sync delta): rows may refer
   * to decks or versions that are not in the file. Merging drops anything
   * whose parent is still missing afterwards.
   */
  partial?: boolean;
};

/**
 * Parses and validates backup JSON. Throws an Error with a user-readable
 * message when the content is not a backup from this app.
 */
export function parseBackup(text: string, options: ParseBackupOptions = {}): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isObj(raw) || raw.app !== 'mtg-deck-history') {
    throw new Error('That file is not an MTG Deck History backup.');
  }
  if (raw.format !== 1 && raw.format !== 2) {
    throw new Error(`This backup uses format ${String(raw.format)}; this app version reads formats 1 and 2.`);
  }
  for (const key of ['decks', 'deck_versions', 'sideboard_guide_entries', 'matches'] as const) {
    if (!Array.isArray(raw[key])) throw new Error(`Backup is missing "${key}".`);
  }
  const legacy = raw.format === 1;
  const ref = legacy ? legacyRef : (o: Record<string, unknown>, key: string, what: string) => str(o, key, '', what);

  const decks = (raw.decks as unknown[]).map((d) => parseDeck(d, legacy));
  const deck_versions = (raw.deck_versions as unknown[]).map((v) => parseVersion(v, legacy, ref));
  const sideboard_guide_entries = (raw.sideboard_guide_entries as unknown[]).map((g) => parseGuideEntry(g, legacy, ref));
  const matches = (raw.matches as unknown[]).map((m) => parseMatch(m, legacy, ref));
  const tombstones = legacy || !Array.isArray(raw.tombstones) ? [] : (raw.tombstones as unknown[]).map(parseTombstone);

  const deckUids = new Set(decks.map((d) => d.uid));
  const versionUids = new Set(deck_versions.map((v) => v.uid));
  if (deckUids.size !== decks.length) throw new Error('Backup contains duplicate deck ids.');
  if (versionUids.size !== deck_versions.length) throw new Error('Backup contains duplicate version ids.');
  if (!options.partial) {
    for (const v of deck_versions) {
      if (!deckUids.has(v.deck_uid)) throw new Error(`Version ${v.uid} refers to a deck that is not in the backup.`);
    }
    for (const g of sideboard_guide_entries) {
      if (!versionUids.has(g.version_uid)) throw new Error(`Sideboard plan ${g.uid} refers to a version that is not in the backup.`);
    }
    for (const m of matches) {
      if (!deckUids.has(m.deck_uid) || !versionUids.has(m.version_uid)) {
        throw new Error(`Match ${m.uid} refers to a deck or version that is not in the backup.`);
      }
    }
  }

  return {
    app: 'mtg-deck-history',
    format: BACKUP_FORMAT,
    exported_at: isStr(raw.exported_at) ? raw.exported_at : '',
    decks,
    deck_versions,
    sideboard_guide_entries,
    matches,
    tombstones,
  };
}

type RefFn = (o: Record<string, unknown>, key: string, what: string) => string;

/** Format 1 rows reference by integer id; derive stable uids from them. */
function legacyUid(kind: string, id: number): string {
  return `legacy-${kind}-${id}`;
}

function legacyRef(o: Record<string, unknown>, key: string, what: string): string {
  const kind = key === 'deck_uid' ? 'deck' : 'version';
  return legacyUid(kind, int(o, key.replace('_uid', '_id'), what));
}

function str(o: Record<string, unknown>, key: string, fallback = '', requiredFor?: string): string {
  const v = o[key];
  if (isStr(v) && (v !== '' || !requiredFor)) return v;
  if (requiredFor) throw new Error(`${requiredFor} is missing "${key}".`);
  return fallback;
}

function int(o: Record<string, unknown>, key: string, what: string): number {
  const v = o[key];
  if (!isInt(v)) throw new Error(`${what} has an invalid "${key}".`);
  return v;
}

function stamps(o: Record<string, unknown>) {
  const created_at = str(o, 'created_at', new Date().toISOString());
  const updated_at = str(o, 'updated_at', created_at);
  return { created_at, updated_at };
}

function uidOf(o: Record<string, unknown>, legacy: boolean, kind: string, what: string): string {
  return legacy ? legacyUid(kind, int(o, 'id', what)) : str(o, 'uid', '', what);
}

function parseDeck(raw: unknown, legacy: boolean): BackupDeck {
  if (!isObj(raw)) throw new Error('A deck entry is malformed.');
  return {
    uid: uidOf(raw, legacy, 'deck', 'A deck'),
    name: str(raw, 'name'),
    format: str(raw, 'format'),
    archetype: str(raw, 'archetype'),
    notes: str(raw, 'notes'),
    colors: str(raw, 'colors'),
    key_card: str(raw, 'key_card'),
    key_card_image: str(raw, 'key_card_image'),
    ...stamps(raw),
  };
}

function parseVersion(raw: unknown, legacy: boolean, ref: RefFn): BackupVersion {
  if (!isObj(raw)) throw new Error('A version entry is malformed.');
  return {
    uid: uidOf(raw, legacy, 'version', 'A version'),
    deck_uid: ref(raw, 'deck_uid', 'A version'),
    version_number: int(raw, 'version_number', 'A version'),
    minor_number: isInt(raw.minor_number) ? raw.minor_number : 0,
    label: str(raw, 'label'),
    moxfield_url: str(raw, 'moxfield_url'),
    decklist: str(raw, 'decklist'),
    notes: str(raw, 'notes'),
    ...stamps(raw),
  };
}

function parseGuideEntry(raw: unknown, legacy: boolean, ref: RefFn): BackupGuideEntry {
  if (!isObj(raw)) throw new Error('A sideboard plan entry is malformed.');
  return {
    uid: uidOf(raw, legacy, 'guide', 'A sideboard plan'),
    version_uid: ref(raw, 'version_uid', 'A sideboard plan'),
    opponent_deck: str(raw, 'opponent_deck'),
    cards_in: str(raw, 'cards_in'),
    cards_out: str(raw, 'cards_out'),
    notes: str(raw, 'notes'),
    ...stamps(raw),
  };
}

function parseMatch(raw: unknown, legacy: boolean, ref: RefFn): BackupMatch {
  if (!isObj(raw)) throw new Error('A match entry is malformed.');
  const pd = raw.play_draw;
  return {
    uid: uidOf(raw, legacy, 'match', 'A match'),
    deck_uid: ref(raw, 'deck_uid', 'A match'),
    version_uid: ref(raw, 'version_uid', 'A match'),
    opponent_name: str(raw, 'opponent_name'),
    event: str(raw, 'event'),
    event_uid: str(raw, 'event_uid'),
    opponent_deck: str(raw, 'opponent_deck'),
    game_wins: int(raw, 'game_wins', 'A match'),
    game_losses: int(raw, 'game_losses', 'A match'),
    game_draws: int(raw, 'game_draws', 'A match'),
    play_draw: pd === 'play' || pd === 'draw' ? pd : '',
    notes: str(raw, 'notes'),
    game1_notes: str(raw, 'game1_notes'),
    game2_notes: str(raw, 'game2_notes'),
    game3_notes: str(raw, 'game3_notes'),
    sideboarded: str(raw, 'sideboarded'),
    played_at: str(raw, 'played_at'),
    ...stamps(raw),
  };
}

const TOMBSTONE_KINDS: TombstoneKind[] = ['deck', 'version', 'guide', 'match'];

function parseTombstone(raw: unknown): Tombstone {
  if (!isObj(raw)) throw new Error('A tombstone entry is malformed.');
  const kind = raw.kind;
  if (!isStr(kind) || !TOMBSTONE_KINDS.includes(kind as TombstoneKind)) throw new Error('A tombstone has an invalid kind.');
  return { uid: str(raw, 'uid', '', 'A tombstone'), kind: kind as TombstoneKind, deleted_at: str(raw, 'deleted_at', '', 'A tombstone') };
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/**
 * Replaces everything on this device with the backup's contents, atomically.
 * Rows whose uid already exists keep their local integer id, so open screens
 * and links stay valid across a sync.
 */
export async function importBackup(db: SQLiteDatabase, backup: Backup): Promise<void> {
  await db.withTransactionAsync(async () => {
    const existing = async (table: string) => {
      const rows = await db.getAllAsync<{ id: number; uid: string }>(`SELECT id, uid FROM ${table}`);
      return new Map(rows.map((r) => [r.uid, r.id]));
    };
    const [deckIds, versionIds, guideIds, matchIds] = await Promise.all([
      existing('decks'),
      existing('deck_versions'),
      existing('sideboard_guide_entries'),
      existing('matches'),
    ]);

    await db.runAsync('DELETE FROM matches');
    await db.runAsync('DELETE FROM sideboard_guide_entries');
    await db.runAsync('DELETE FROM deck_versions');
    await db.runAsync('DELETE FROM decks');
    await db.runAsync('DELETE FROM tombstones');

    const newDeckIds = new Map<string, number>();
    for (const d of backup.decks) {
      const r = await db.runAsync(
        'INSERT INTO decks (id, uid, name, format, archetype, notes, colors, key_card, key_card_image, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        deckIds.get(d.uid) ?? null,
        d.uid,
        d.name,
        d.format,
        d.archetype,
        d.notes,
        d.colors,
        d.key_card,
        d.key_card_image,
        d.created_at,
        d.updated_at
      );
      newDeckIds.set(d.uid, r.lastInsertRowId);
    }
    const newVersionIds = new Map<string, number>();
    for (const v of backup.deck_versions) {
      const r = await db.runAsync(
        'INSERT INTO deck_versions (id, uid, deck_id, version_number, minor_number, label, moxfield_url, decklist, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        versionIds.get(v.uid) ?? null,
        v.uid,
        newDeckIds.get(v.deck_uid)!,
        v.version_number,
        v.minor_number,
        v.label,
        v.moxfield_url,
        v.decklist,
        v.notes,
        v.created_at,
        v.updated_at
      );
      newVersionIds.set(v.uid, r.lastInsertRowId);
    }
    for (const g of backup.sideboard_guide_entries) {
      await db.runAsync(
        'INSERT INTO sideboard_guide_entries (id, uid, version_id, opponent_deck, cards_in, cards_out, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        guideIds.get(g.uid) ?? null,
        g.uid,
        newVersionIds.get(g.version_uid)!,
        g.opponent_deck,
        g.cards_in,
        g.cards_out,
        g.notes,
        g.created_at,
        g.updated_at
      );
    }
    for (const m of backup.matches) {
      await db.runAsync(
        `INSERT INTO matches
          (id, uid, deck_id, version_id, opponent_name, event, event_uid, opponent_deck, game_wins, game_losses, game_draws, play_draw, notes, game1_notes, game2_notes, game3_notes, sideboarded, played_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        matchIds.get(m.uid) ?? null,
        m.uid,
        newDeckIds.get(m.deck_uid)!,
        newVersionIds.get(m.version_uid)!,
        m.opponent_name,
        m.event,
        m.event_uid,
        m.opponent_deck,
        m.game_wins,
        m.game_losses,
        m.game_draws,
        m.play_draw,
        m.notes,
        m.game1_notes,
        m.game2_notes,
        m.game3_notes,
        m.sideboarded,
        m.played_at,
        m.created_at,
        m.updated_at
      );
    }
    for (const t of backup.tombstones) {
      await db.runAsync('INSERT OR REPLACE INTO tombstones (uid, kind, deleted_at) VALUES (?, ?, ?)', t.uid, t.kind, t.deleted_at);
    }
  });
}
