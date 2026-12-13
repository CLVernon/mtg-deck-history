import type { SQLiteDatabase } from 'expo-sqlite';

import type { Deck, DeckVersion, Match, SideboardGuideEntry } from './types';

/**
 * A full copy of the database as plain JSON. Used for moving data between
 * devices: export on one, share the file, import on the other.
 */
export type Backup = {
  app: 'mtg-deck-history';
  format: 1;
  exported_at: string;
  decks: Deck[];
  deck_versions: DeckVersion[];
  sideboard_guide_entries: SideboardGuideEntry[];
  matches: Match[];
};

export const BACKUP_FORMAT = 1;

export async function exportBackup(db: SQLiteDatabase): Promise<Backup> {
  const [decks, deck_versions, sideboard_guide_entries, matches] = await Promise.all([
    db.getAllAsync<Deck>('SELECT * FROM decks ORDER BY id'),
    db.getAllAsync<DeckVersion>('SELECT * FROM deck_versions ORDER BY id'),
    db.getAllAsync<SideboardGuideEntry>('SELECT * FROM sideboard_guide_entries ORDER BY id'),
    db.getAllAsync<Match>('SELECT * FROM matches ORDER BY id'),
  ]);
  return {
    app: 'mtg-deck-history',
    format: BACKUP_FORMAT,
    exported_at: new Date().toISOString(),
    decks,
    deck_versions,
    sideboard_guide_entries,
    matches,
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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/**
 * Parses and validates backup JSON. Throws an Error with a user-readable
 * message when the content is not a backup from this app, so the import
 * screen can show it directly.
 */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isObj(raw) || raw.app !== 'mtg-deck-history') {
    throw new Error('That file is not an MTG Deck History backup.');
  }
  if (raw.format !== BACKUP_FORMAT) {
    throw new Error(`This backup uses format ${String(raw.format)}; this app version reads format ${BACKUP_FORMAT}.`);
  }
  const lists = ['decks', 'deck_versions', 'sideboard_guide_entries', 'matches'] as const;
  for (const key of lists) {
    if (!Array.isArray(raw[key])) throw new Error(`Backup is missing "${key}".`);
  }
  const decks = (raw.decks as unknown[]).map(parseDeck);
  const deck_versions = (raw.deck_versions as unknown[]).map(parseVersion);
  const sideboard_guide_entries = (raw.sideboard_guide_entries as unknown[]).map(parseGuideEntry);
  const matches = (raw.matches as unknown[]).map(parseMatch);

  const deckIds = new Set(decks.map((d) => d.id));
  const versionIds = new Set(deck_versions.map((v) => v.id));
  for (const v of deck_versions) {
    if (!deckIds.has(v.deck_id)) throw new Error(`Version ${v.id} refers to a deck that is not in the backup.`);
  }
  for (const g of sideboard_guide_entries) {
    if (!versionIds.has(g.version_id)) throw new Error(`Sideboard plan ${g.id} refers to a version that is not in the backup.`);
  }
  for (const m of matches) {
    if (!deckIds.has(m.deck_id) || !versionIds.has(m.version_id)) {
      throw new Error(`Match ${m.id} refers to a deck or version that is not in the backup.`);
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
  };
}

function str(o: Record<string, unknown>, key: string, fallback = ''): string {
  const v = o[key];
  return isStr(v) ? v : fallback;
}

function int(o: Record<string, unknown>, key: string, what: string): number {
  const v = o[key];
  if (!isInt(v)) throw new Error(`${what} has an invalid "${key}".`);
  return v;
}

function parseDeck(raw: unknown): Deck {
  if (!isObj(raw)) throw new Error('A deck entry is malformed.');
  return {
    id: int(raw, 'id', 'A deck'),
    name: str(raw, 'name'),
    format: str(raw, 'format'),
    notes: str(raw, 'notes'),
    created_at: str(raw, 'created_at', new Date().toISOString()),
  };
}

function parseVersion(raw: unknown): DeckVersion {
  if (!isObj(raw)) throw new Error('A version entry is malformed.');
  return {
    id: int(raw, 'id', 'A version'),
    deck_id: int(raw, 'deck_id', 'A version'),
    version_number: int(raw, 'version_number', 'A version'),
    label: str(raw, 'label'),
    moxfield_url: str(raw, 'moxfield_url'),
    decklist: str(raw, 'decklist'),
    notes: str(raw, 'notes'),
    created_at: str(raw, 'created_at', new Date().toISOString()),
  };
}

function parseGuideEntry(raw: unknown): SideboardGuideEntry {
  if (!isObj(raw)) throw new Error('A sideboard plan entry is malformed.');
  return {
    id: int(raw, 'id', 'A sideboard plan'),
    version_id: int(raw, 'version_id', 'A sideboard plan'),
    opponent_deck: str(raw, 'opponent_deck'),
    cards_in: str(raw, 'cards_in'),
    cards_out: str(raw, 'cards_out'),
    notes: str(raw, 'notes'),
    created_at: str(raw, 'created_at', new Date().toISOString()),
  };
}

function parseMatch(raw: unknown): Match {
  if (!isObj(raw)) throw new Error('A match entry is malformed.');
  const pd = raw.play_draw;
  return {
    id: int(raw, 'id', 'A match'),
    deck_id: int(raw, 'deck_id', 'A match'),
    version_id: int(raw, 'version_id', 'A match'),
    opponent_name: str(raw, 'opponent_name'),
    event: str(raw, 'event'),
    opponent_deck: str(raw, 'opponent_deck'),
    game_wins: int(raw, 'game_wins', 'A match'),
    game_losses: int(raw, 'game_losses', 'A match'),
    game_draws: int(raw, 'game_draws', 'A match'),
    play_draw: pd === 'play' || pd === 'draw' ? pd : '',
    notes: str(raw, 'notes'),
    sideboarded: str(raw, 'sideboarded'),
    played_at: str(raw, 'played_at'),
    created_at: str(raw, 'created_at', new Date().toISOString()),
  };
}

/** Replaces everything on this device with the backup's contents, atomically. */
export async function importBackup(db: SQLiteDatabase, backup: Backup): Promise<void> {
  await db.withTransactionAsync(async () => {
    const txn = db;
    await txn.runAsync('DELETE FROM matches');
    await txn.runAsync('DELETE FROM sideboard_guide_entries');
    await txn.runAsync('DELETE FROM deck_versions');
    await txn.runAsync('DELETE FROM decks');
    for (const d of backup.decks) {
      await txn.runAsync(
        'INSERT INTO decks (id, name, format, notes, created_at) VALUES (?, ?, ?, ?, ?)',
        d.id,
        d.name,
        d.format,
        d.notes,
        d.created_at
      );
    }
    for (const v of backup.deck_versions) {
      await txn.runAsync(
        'INSERT INTO deck_versions (id, deck_id, version_number, label, moxfield_url, decklist, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        v.id,
        v.deck_id,
        v.version_number,
        v.label,
        v.moxfield_url,
        v.decklist,
        v.notes,
        v.created_at
      );
    }
    for (const g of backup.sideboard_guide_entries) {
      await txn.runAsync(
        'INSERT INTO sideboard_guide_entries (id, version_id, opponent_deck, cards_in, cards_out, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        g.id,
        g.version_id,
        g.opponent_deck,
        g.cards_in,
        g.cards_out,
        g.notes,
        g.created_at
      );
    }
    for (const m of backup.matches) {
      await txn.runAsync(
        `INSERT INTO matches
          (id, deck_id, version_id, opponent_name, event, opponent_deck, game_wins, game_losses, game_draws, play_draw, notes, sideboarded, played_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        m.id,
        m.deck_id,
        m.version_id,
        m.opponent_name,
        m.event,
        m.opponent_deck,
        m.game_wins,
        m.game_losses,
        m.game_draws,
        m.play_draw,
        m.notes,
        m.sideboarded,
        m.played_at,
        m.created_at
      );
    }
  });
}
