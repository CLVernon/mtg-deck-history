import { DECK_OPTIONS } from './deckOptions';
import { nextVersionNumber, type VersionKind, type VersionNumber } from './versions';
import type { SQLiteDatabase } from 'expo-sqlite';

import { emitChange } from './changes';
import { normalizeIdentity } from './mana';
import type {
  Deck,
  DeckInput,
  DeckSummary,
  DeckVersion,
  DeckVersionSummary,
  GuideEntryInput,
  Match,
  MatchInput,
  MatchWithContext,
  OpponentDeckHistory,
  SideboardGuideEntry,
  SideboardGuideEntryWithContext,
  DeckSuggestionField,
  SuggestionField,
  TombstoneKind,
  VersionInput,
} from './types';
import { fromRow, toRow, type CardData } from './cardData';
import { eventIdOf } from './events';
import { newUid, nowIso } from './uid';

const clean = (s: string) => s.trim();

async function tombstone(db: SQLiteDatabase, kind: TombstoneKind, uids: string[]): Promise<void> {
  const at = nowIso();
  for (const uid of uids) {
    await db.runAsync('INSERT OR REPLACE INTO tombstones (uid, kind, deleted_at) VALUES (?, ?, ?)', uid, kind, at);
  }
}

/**
 * Forgets every deletion this device recorded. Called when the device joins
 * an account, so things deleted here before it was signed in (stale copies,
 * sample data, an old backup) are not deleted from the account too.
 */
export async function clearTombstones(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM tombstones');
}

async function uidsWhere(db: SQLiteDatabase, sql: string, ...params: (string | number)[]): Promise<string[]> {
  const rows = await db.getAllAsync<{ uid: string }>(sql, ...params);
  return rows.map((r) => r.uid);
}

// ---------------------------------------------------------------------------
// Decks
// ---------------------------------------------------------------------------

export async function listDecks(db: SQLiteDatabase): Promise<DeckSummary[]> {
  return db.getAllAsync<DeckSummary>(`
    SELECT d.*,
      (SELECT COUNT(*) FROM deck_versions v WHERE v.deck_id = d.id) AS version_count,
      (SELECT COUNT(*) FROM matches m WHERE m.deck_id = d.id) AS match_count,
      (SELECT COUNT(*) FROM matches m WHERE m.deck_id = d.id AND m.game_wins > m.game_losses) AS match_wins,
      (SELECT COUNT(*) FROM matches m WHERE m.deck_id = d.id AND m.game_losses > m.game_wins) AS match_losses,
      (SELECT COUNT(*) FROM matches m WHERE m.deck_id = d.id AND m.game_wins = m.game_losses) AS match_draws,
      (SELECT v.version_number FROM deck_versions v WHERE v.deck_id = d.id ORDER BY v.version_number DESC, v.minor_number DESC LIMIT 1) AS latest_version_number,
      (SELECT v.minor_number FROM deck_versions v WHERE v.deck_id = d.id ORDER BY v.version_number DESC, v.minor_number DESC LIMIT 1) AS latest_minor_number,
      (SELECT v.label FROM deck_versions v WHERE v.deck_id = d.id ORDER BY v.version_number DESC, v.minor_number DESC LIMIT 1) AS latest_version_label,
      (SELECT COUNT(*) FROM matches m WHERE m.version_id = lv.id) AS latest_match_count,
      (SELECT COUNT(*) FROM matches m WHERE m.version_id = lv.id AND m.game_wins > m.game_losses) AS latest_match_wins,
      (SELECT COUNT(*) FROM matches m WHERE m.version_id = lv.id AND m.game_losses > m.game_wins) AS latest_match_losses,
      (SELECT COUNT(*) FROM matches m WHERE m.version_id = lv.id AND m.game_wins = m.game_losses) AS latest_match_draws,
      (SELECT MAX(m.played_at) FROM matches m WHERE m.deck_id = d.id) AS last_played
    FROM decks d
    LEFT JOIN deck_versions lv ON lv.id = (
      SELECT v.id FROM deck_versions v WHERE v.deck_id = d.id ORDER BY v.version_number DESC, v.minor_number DESC LIMIT 1
    )
    ORDER BY last_played IS NULL, last_played DESC, d.name COLLATE NOCASE ASC
  `);
}

export async function getDeck(db: SQLiteDatabase, id: number): Promise<Deck | null> {
  return db.getFirstAsync<Deck>('SELECT * FROM decks WHERE id = ?', id);
}

/** Creates a deck and, when given, its first version (always v1) in one transaction. */
export async function createDeck(db: SQLiteDatabase, input: DeckInput, firstVersion?: VersionInput): Promise<number> {
  const now = nowIso();
  let deckId = 0;
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      'INSERT INTO decks (uid, name, format, archetype, notes, colors, key_card, key_card_image, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newUid(),
      clean(input.name),
      clean(input.format),
      clean(input.archetype),
      clean(input.notes),
      normalizeIdentity(input.colors),
      clean(input.key_card),
      clean(input.key_card_image),
      now,
      now
    );
    deckId = result.lastInsertRowId;
    if (firstVersion) await insertVersion(db, deckId, firstVersion, {});
  });
  emitChange('local');
  return deckId;
}

export async function updateDeck(db: SQLiteDatabase, id: number, input: DeckInput): Promise<void> {
  await db.runAsync(
    'UPDATE decks SET name = ?, format = ?, archetype = ?, notes = ?, colors = ?, key_card = ?, key_card_image = ?, updated_at = ? WHERE id = ?',
    clean(input.name),
    clean(input.format),
    clean(input.archetype),
    clean(input.notes),
    normalizeIdentity(input.colors),
    clean(input.key_card),
    clean(input.key_card_image),
    nowIso(),
    id
  );
  emitChange('local');
}

/** Records the art looked up for a deck's key card (see lib/keyCardArt.ts). */
export async function setDeckArt(db: SQLiteDatabase, id: number, image: string): Promise<void> {
  await db.runAsync('UPDATE decks SET key_card_image = ?, updated_at = ? WHERE id = ?', clean(image), nowIso(), id);
  emitChange('local');
}

export async function deleteDeck(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await tombstone(db, 'match', await uidsWhere(db, 'SELECT uid FROM matches WHERE deck_id = ?', id));
    await tombstone(
      db,
      'guide',
      await uidsWhere(db, 'SELECT uid FROM sideboard_guide_entries WHERE version_id IN (SELECT id FROM deck_versions WHERE deck_id = ?)', id)
    );
    await tombstone(db, 'version', await uidsWhere(db, 'SELECT uid FROM deck_versions WHERE deck_id = ?', id));
    await tombstone(db, 'deck', await uidsWhere(db, 'SELECT uid FROM decks WHERE id = ?', id));
    await db.runAsync('DELETE FROM matches WHERE deck_id = ?', id);
    await db.runAsync(
      'DELETE FROM sideboard_guide_entries WHERE version_id IN (SELECT id FROM deck_versions WHERE deck_id = ?)',
      id
    );
    await db.runAsync('DELETE FROM deck_versions WHERE deck_id = ?', id);
    await db.runAsync('DELETE FROM decks WHERE id = ?', id);
  });
  emitChange('local');
}

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

export async function listVersions(db: SQLiteDatabase, deckId: number): Promise<DeckVersionSummary[]> {
  return db.getAllAsync<DeckVersionSummary>(
    `
    SELECT v.*,
      (SELECT COUNT(*) FROM matches m WHERE m.version_id = v.id) AS match_count,
      (SELECT COUNT(*) FROM sideboard_guide_entries g WHERE g.version_id = v.id) AS guide_count
    FROM deck_versions v
    WHERE v.deck_id = ?
    ORDER BY v.version_number DESC, v.minor_number DESC
  `,
    deckId
  );
}

export async function getVersion(db: SQLiteDatabase, id: number): Promise<DeckVersion | null> {
  return db.getFirstAsync<DeckVersion>('SELECT * FROM deck_versions WHERE id = ?', id);
}

export async function getLatestVersion(db: SQLiteDatabase, deckId: number): Promise<DeckVersion | null> {
  return db.getFirstAsync<DeckVersion>(
    'SELECT * FROM deck_versions WHERE deck_id = ? ORDER BY version_number DESC, minor_number DESC LIMIT 1',
    deckId
  );
}

export async function createVersion(
  db: SQLiteDatabase,
  deckId: number,
  input: VersionInput,
  options: { kind?: VersionKind; copyGuideFromVersionId?: number | null } = {}
): Promise<number> {
  let newId = 0;
  await db.withTransactionAsync(async () => {
    newId = await insertVersion(db, deckId, input, options);
  });
  emitChange('local');
  return newId;
}

/** Inserts a version numbered after the deck's current highest. Call inside a transaction. */
async function insertVersion(
  db: SQLiteDatabase,
  deckId: number,
  input: VersionInput,
  options: { kind?: VersionKind; copyGuideFromVersionId?: number | null }
): Promise<number> {
  const now = nowIso();
  {
    const existing = await db.getAllAsync<VersionNumber>(
      'SELECT version_number, minor_number FROM deck_versions WHERE deck_id = ?',
      deckId
    );
    const next = nextVersionNumber(existing, options.kind ?? 'major');
    const result = await db.runAsync(
      'INSERT INTO deck_versions (uid, deck_id, version_number, minor_number, label, moxfield_url, decklist, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newUid(),
      deckId,
      next.version_number,
      next.minor_number,
      clean(input.label),
      clean(input.moxfield_url),
      input.decklist.trim(),
      clean(input.notes),
      now,
      now
    );
    const newId = result.lastInsertRowId;
    if (options.copyGuideFromVersionId) {
      await db.runAsync(
        `INSERT INTO sideboard_guide_entries (uid, version_id, opponent_deck, cards_in, cards_out, notes, created_at, updated_at)
         SELECT lower(hex(randomblob(16))), ?, opponent_deck, cards_in, cards_out, notes, ?, ?
         FROM sideboard_guide_entries WHERE version_id = ? ORDER BY id`,
        newId,
        now,
        now,
        options.copyGuideFromVersionId
      );
    }
    return newId;
  }
}

export async function updateVersion(db: SQLiteDatabase, id: number, input: VersionInput): Promise<void> {
  await db.runAsync(
    'UPDATE deck_versions SET label = ?, moxfield_url = ?, decklist = ?, notes = ?, updated_at = ? WHERE id = ?',
    clean(input.label),
    clean(input.moxfield_url),
    input.decklist.trim(),
    clean(input.notes),
    nowIso(),
    id
  );
  emitChange('local');
}

/** Deletes a version. Fails (returns false) when matches still reference it. */
export async function deleteVersion(db: SQLiteDatabase, id: number): Promise<boolean> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM matches WHERE version_id = ?', id);
  if ((row?.n ?? 0) > 0) return false;
  await db.withTransactionAsync(async () => {
    await tombstone(db, 'guide', await uidsWhere(db, 'SELECT uid FROM sideboard_guide_entries WHERE version_id = ?', id));
    await tombstone(db, 'version', await uidsWhere(db, 'SELECT uid FROM deck_versions WHERE id = ?', id));
    await db.runAsync('DELETE FROM sideboard_guide_entries WHERE version_id = ?', id);
    await db.runAsync('DELETE FROM deck_versions WHERE id = ?', id);
  });
  emitChange('local');
  return true;
}

// ---------------------------------------------------------------------------
// Sideboard guide
// ---------------------------------------------------------------------------

export async function listGuideEntries(db: SQLiteDatabase, versionId: number): Promise<SideboardGuideEntry[]> {
  return db.getAllAsync<SideboardGuideEntry>(
    'SELECT * FROM sideboard_guide_entries WHERE version_id = ? ORDER BY opponent_deck COLLATE NOCASE ASC',
    versionId
  );
}

export async function getGuideEntry(db: SQLiteDatabase, id: number): Promise<SideboardGuideEntry | null> {
  return db.getFirstAsync<SideboardGuideEntry>('SELECT * FROM sideboard_guide_entries WHERE id = ?', id);
}

export async function findGuideEntry(
  db: SQLiteDatabase,
  versionId: number,
  opponentDeck: string
): Promise<SideboardGuideEntry | null> {
  const needle = clean(opponentDeck);
  if (needle === '') return null;
  return db.getFirstAsync<SideboardGuideEntry>(
    'SELECT * FROM sideboard_guide_entries WHERE version_id = ? AND opponent_deck = ? COLLATE NOCASE LIMIT 1',
    versionId,
    needle
  );
}

/** Every sideboard plan written for an opponent deck, across all of the user's decks and versions. */
export async function listGuideEntriesForOpponentDeck(
  db: SQLiteDatabase,
  opponentDeck: string
): Promise<SideboardGuideEntryWithContext[]> {
  return db.getAllAsync<SideboardGuideEntryWithContext>(
    `
    SELECT g.*, d.id AS deck_id, d.name AS deck_name, v.version_number, v.minor_number, v.label AS version_label
    FROM sideboard_guide_entries g
    JOIN deck_versions v ON v.id = g.version_id
    JOIN decks d ON d.id = v.deck_id
    WHERE g.opponent_deck = ? COLLATE NOCASE
    ORDER BY d.name COLLATE NOCASE ASC, v.version_number DESC, v.minor_number DESC
  `,
    clean(opponentDeck)
  );
}

/** Every plan written for a deck, across its versions, newest version first: the pool a similar matchup can borrow from. */
export async function listGuideEntriesForDeck(db: SQLiteDatabase, deckId: number): Promise<SideboardGuideEntryWithContext[]> {
  return db.getAllAsync<SideboardGuideEntryWithContext>(
    `
    SELECT g.*, d.id AS deck_id, d.name AS deck_name, v.version_number, v.minor_number, v.label AS version_label
    FROM sideboard_guide_entries g
    JOIN deck_versions v ON v.id = g.version_id
    JOIN decks d ON d.id = v.deck_id
    WHERE d.id = ?
    ORDER BY v.version_number DESC, v.minor_number DESC, g.opponent_deck COLLATE NOCASE ASC
  `,
    deckId
  );
}

export async function createGuideEntry(db: SQLiteDatabase, versionId: number, input: GuideEntryInput): Promise<number> {
  const now = nowIso();
  const result = await db.runAsync(
    'INSERT INTO sideboard_guide_entries (uid, version_id, opponent_deck, cards_in, cards_out, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    newUid(),
    versionId,
    clean(input.opponent_deck),
    input.cards_in.trim(),
    input.cards_out.trim(),
    clean(input.notes),
    now,
    now
  );
  emitChange('local');
  return result.lastInsertRowId;
}

export async function updateGuideEntry(db: SQLiteDatabase, id: number, input: GuideEntryInput): Promise<void> {
  await db.runAsync(
    'UPDATE sideboard_guide_entries SET opponent_deck = ?, cards_in = ?, cards_out = ?, notes = ?, updated_at = ? WHERE id = ?',
    clean(input.opponent_deck),
    input.cards_in.trim(),
    input.cards_out.trim(),
    clean(input.notes),
    nowIso(),
    id
  );
  emitChange('local');
}

export async function deleteGuideEntry(db: SQLiteDatabase, id: number): Promise<void> {
  await tombstone(db, 'guide', await uidsWhere(db, 'SELECT uid FROM sideboard_guide_entries WHERE id = ?', id));
  await db.runAsync('DELETE FROM sideboard_guide_entries WHERE id = ?', id);
  emitChange('local');
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

const MATCH_SELECT = `
  SELECT m.*, d.name AS deck_name, v.version_number, v.minor_number, v.label AS version_label
  FROM matches m
  JOIN decks d ON d.id = m.deck_id
  JOIN deck_versions v ON v.id = m.version_id
`;
const MATCH_ORDER = ' ORDER BY m.played_at DESC, m.id DESC';

export async function listMatchesForDeck(
  db: SQLiteDatabase,
  deckId: number,
  versionId?: number | null
): Promise<MatchWithContext[]> {
  if (versionId) {
    return db.getAllAsync<MatchWithContext>(
      `${MATCH_SELECT} WHERE m.deck_id = ? AND m.version_id = ?${MATCH_ORDER}`,
      deckId,
      versionId
    );
  }
  return db.getAllAsync<MatchWithContext>(`${MATCH_SELECT} WHERE m.deck_id = ?${MATCH_ORDER}`, deckId);
}

export async function listAllMatches(db: SQLiteDatabase): Promise<MatchWithContext[]> {
  return db.getAllAsync<MatchWithContext>(`${MATCH_SELECT}${MATCH_ORDER}`);
}

/** The matches of one event, by the id `eventIdOf` gives (stored, or derived for rows without one). */
export async function listMatchesForEvent(db: SQLiteDatabase, eventId: string): Promise<MatchWithContext[]> {
  if (eventId === '') return [];
  return (await listAllMatches(db)).filter((m) => eventIdOf(m) === eventId);
}

/**
 * Matches played between two days (inclusive) plus every casual match, newest
 * logged first: what the match form offers as events to continue.
 */
export async function listMatchesAround(db: SQLiteDatabase, from: string, to: string): Promise<MatchWithContext[]> {
  return db.getAllAsync<MatchWithContext>(
    `${MATCH_SELECT} WHERE (m.played_at BETWEEN ? AND ?) OR lower(m.event) LIKE '%casual%' ORDER BY m.created_at DESC, m.id DESC`,
    from,
    to
  );
}

/** Gives the given matches a new event name; returns how many changed. The rows sync as edits. */
export async function renameEvent(db: SQLiteDatabase, matchIds: number[], to: string): Promise<number> {
  if (matchIds.length === 0) return 0;
  const result = await db.runAsync(
    `UPDATE matches SET event = ?, updated_at = ? WHERE id IN (${matchIds.map(() => '?').join(', ')})`,
    clean(to),
    nowIso(),
    ...matchIds
  );
  if (result.changes > 0) emitChange('local');
  return result.changes;
}

export async function listMatchesForOpponent(db: SQLiteDatabase, opponentName: string): Promise<MatchWithContext[]> {
  return db.getAllAsync<MatchWithContext>(
    `${MATCH_SELECT} WHERE m.opponent_name = ? COLLATE NOCASE${MATCH_ORDER}`,
    clean(opponentName)
  );
}

export async function listMatchesForOpponentDeck(
  db: SQLiteDatabase,
  opponentDeck: string
): Promise<MatchWithContext[]> {
  return db.getAllAsync<MatchWithContext>(
    `${MATCH_SELECT} WHERE m.opponent_deck = ? COLLATE NOCASE${MATCH_ORDER}`,
    clean(opponentDeck)
  );
}

/** Earlier matches of this deck against an opponent deck that recorded what was sideboarded, newest first. */
/** Earlier matches of this deck against an opponent deck that carry any notes, newest first: the matchup's notebook. */
export async function listNotedMatches(db: SQLiteDatabase, deckId: number, opponentDeck: string, excludeMatchId = 0): Promise<MatchWithContext[]> {
  const needle = clean(opponentDeck);
  if (needle === '') return [];
  return db.getAllAsync<MatchWithContext>(
    `${MATCH_SELECT} WHERE m.deck_id = ? AND m.opponent_deck = ? COLLATE NOCASE AND m.id <> ?
       AND (trim(m.notes) <> '' OR trim(m.game1_notes) <> '' OR trim(m.game2_notes) <> '' OR trim(m.game3_notes) <> '')${MATCH_ORDER} LIMIT 30`,
    deckId,
    needle,
    excludeMatchId
  );
}

export async function listSideboardedMatches(
  db: SQLiteDatabase,
  deckId: number,
  opponentDeck: string,
  excludeMatchId = 0
): Promise<MatchWithContext[]> {
  const needle = clean(opponentDeck);
  if (needle === '') return [];
  return db.getAllAsync<MatchWithContext>(
    `${MATCH_SELECT} WHERE m.deck_id = ? AND m.opponent_deck = ? COLLATE NOCASE AND trim(m.sideboarded) <> '' AND m.id <> ?${MATCH_ORDER} LIMIT 50`,
    deckId,
    needle,
    excludeMatchId
  );
}

/** Decks an opponent has shown up with, most recently played first, with your record against each. */
export async function listOpponentDeckHistory(db: SQLiteDatabase, opponentName: string): Promise<OpponentDeckHistory[]> {
  const needle = clean(opponentName);
  if (needle === '') return [];
  return db.getAllAsync<OpponentDeckHistory>(
    `SELECT opponent_deck,
       COUNT(*) AS matches,
       SUM(CASE WHEN game_wins > game_losses THEN 1 ELSE 0 END) AS wins,
       SUM(CASE WHEN game_losses > game_wins THEN 1 ELSE 0 END) AS losses,
       MAX(played_at) AS last_played
     FROM matches
     WHERE opponent_name = ? COLLATE NOCASE AND opponent_deck <> ''
     GROUP BY opponent_deck COLLATE NOCASE
     ORDER BY last_played DESC, matches DESC`,
    needle
  );
}

export async function getMatch(db: SQLiteDatabase, id: number): Promise<MatchWithContext | null> {
  return db.getFirstAsync<MatchWithContext>(`${MATCH_SELECT} WHERE m.id = ?`, id);
}

export async function createMatch(db: SQLiteDatabase, deckId: number, input: MatchInput): Promise<number> {
  const now = nowIso();
  const result = await db.runAsync(
    `INSERT INTO matches
      (uid, deck_id, version_id, opponent_name, event, event_uid, opponent_deck, game_wins, game_losses, game_draws, play_draw, notes, game1_notes, game2_notes, game3_notes, sideboarded, played_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newUid(),
    deckId,
    input.version_id,
    clean(input.opponent_name),
    clean(input.event),
    clean(input.event) === '' ? '' : input.event_uid,
    clean(input.opponent_deck),
    input.game_wins,
    input.game_losses,
    input.game_draws,
    input.play_draw,
    input.notes.trim(),
    input.game1_notes.trim(),
    input.game2_notes.trim(),
    input.game3_notes.trim(),
    input.sideboarded.trim(),
    input.played_at,
    now,
    now
  );
  emitChange('local');
  return result.lastInsertRowId;
}

export async function updateMatch(db: SQLiteDatabase, id: number, input: MatchInput): Promise<void> {
  await db.runAsync(
    `UPDATE matches SET
      version_id = ?, opponent_name = ?, event = ?, event_uid = ?, opponent_deck = ?,
      game_wins = ?, game_losses = ?, game_draws = ?, play_draw = ?, notes = ?, game1_notes = ?, game2_notes = ?, game3_notes = ?,
      sideboarded = ?, played_at = ?, updated_at = ?
     WHERE id = ?`,
    input.version_id,
    clean(input.opponent_name),
    clean(input.event),
    clean(input.event) === '' ? '' : input.event_uid,
    clean(input.opponent_deck),
    input.game_wins,
    input.game_losses,
    input.game_draws,
    input.play_draw,
    input.notes.trim(),
    input.game1_notes.trim(),
    input.game2_notes.trim(),
    input.game3_notes.trim(),
    input.sideboarded.trim(),
    input.played_at,
    nowIso(),
    id
  );
  emitChange('local');
}

export async function deleteMatch(db: SQLiteDatabase, id: number): Promise<void> {
  await tombstone(db, 'match', await uidsWhere(db, 'SELECT uid FROM matches WHERE id = ?', id));
  await db.runAsync('DELETE FROM matches WHERE id = ?', id);
  emitChange('local');
}

// ---------------------------------------------------------------------------
// Autocomplete suggestions
// ---------------------------------------------------------------------------

const SUGGESTION_COLUMNS: Record<SuggestionField, string> = {
  opponent_name: 'opponent_name',
  event: 'event',
  opponent_deck: 'opponent_deck',
};

/**
 * Distinct previous entries for a text field, most recently used first.
 * Opponent deck names also include names used in sideboard guides so a guide
 * written before the first match against that deck is offered too.
 */
export async function listSuggestions(db: SQLiteDatabase, field: SuggestionField): Promise<string[]> {
  const column = SUGGESTION_COLUMNS[field];
  const rows = await db.getAllAsync<{ value: string }>(
    `SELECT ${column} AS value FROM matches WHERE ${column} <> '' GROUP BY ${column} COLLATE NOCASE ORDER BY MAX(created_at) DESC`
  );
  const values = rows.map((r) => r.value);
  if (field === 'opponent_deck') {
    const guideRows = await db.getAllAsync<{ value: string }>(
      `SELECT opponent_deck AS value FROM sideboard_guide_entries GROUP BY opponent_deck COLLATE NOCASE ORDER BY MAX(created_at) DESC`
    );
    const seen = new Set(values.map((v) => v.toLowerCase()));
    for (const r of guideRows) {
      if (!seen.has(r.value.toLowerCase())) {
        seen.add(r.value.toLowerCase());
        values.push(r.value);
      }
    }
  }
  return values;
}

/**
 * Values for a deck's format or archetype field: ones used by existing decks
 * (most recently edited first) followed by the built-in list, without repeats.
 */
export async function listDeckSuggestions(db: SQLiteDatabase, field: DeckSuggestionField): Promise<string[]> {
  const rows = await db.getAllAsync<{ value: string }>(
    `SELECT ${field} AS value FROM decks WHERE ${field} <> '' GROUP BY ${field} COLLATE NOCASE ORDER BY MAX(updated_at) DESC`
  );
  const values = rows.map((r) => r.value);
  const seen = new Set(values.map((v) => v.toLowerCase()));
  for (const option of DECK_OPTIONS[field]) {
    if (!seen.has(option.toLowerCase())) {
      seen.add(option.toLowerCase());
      values.push(option);
    }
  }
  return values;
}

// ---------------------------------------------------------------------------
// Card data cache (Scryfall; local only, see lib/cardData.ts)
// ---------------------------------------------------------------------------

/** Cached card rows for the given name keys (missing ones are simply absent). */
export async function getCachedCards(db: SQLiteDatabase, nameKeys: string[]): Promise<CardData[]> {
  const out: CardData[] = [];
  for (let i = 0; i < nameKeys.length; i += 100) {
    const chunk = nameKeys.slice(i, i + 100);
    const rows = await db.getAllAsync<ReturnType<typeof toRow>>(
      `SELECT * FROM cards WHERE name_key IN (${chunk.map(() => '?').join(', ')})`,
      ...chunk
    );
    for (const r of rows) out.push(fromRow(r));
  }
  return out;
}

/** Every non-empty deck list on the device, for warming the card cache. */
export async function listDecklists(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ decklist: string }>("SELECT decklist FROM deck_versions WHERE decklist <> ''");
  return rows.map((r) => r.decklist);
}

/** Stores (or refreshes) card rows. A cache write: no change event, nothing to sync. */
export async function putCachedCards(db: SQLiteDatabase, cards: CardData[]): Promise<void> {
  if (cards.length === 0) return;
  await db.withTransactionAsync(async () => {
    for (const c of cards) {
      const r = toRow(c);
      await db.runAsync(
        `INSERT OR REPLACE INTO cards
          (name_key, name, type_line, mana_cost, mana_value, colors, color_identity, keywords, oracle_text, legalities, image_small, image_normal, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        r.name_key, r.name, r.type_line, r.mana_cost, r.mana_value, r.colors, r.color_identity, r.keywords, r.oracle_text, r.legalities, r.image_small, r.image_normal, r.fetched_at
      );
    }
  });
}
