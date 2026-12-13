import type { SQLiteDatabase } from 'expo-sqlite';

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
  SideboardGuideEntry,
  SideboardGuideEntryWithContext,
  SuggestionField,
  VersionInput,
} from './types';

const clean = (s: string) => s.trim();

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
      (SELECT v.version_number FROM deck_versions v WHERE v.deck_id = d.id ORDER BY v.version_number DESC LIMIT 1) AS latest_version_number,
      (SELECT v.label FROM deck_versions v WHERE v.deck_id = d.id ORDER BY v.version_number DESC LIMIT 1) AS latest_version_label
    FROM decks d
    ORDER BY d.name COLLATE NOCASE ASC
  `);
}

export async function getDeck(db: SQLiteDatabase, id: number): Promise<Deck | null> {
  return db.getFirstAsync<Deck>('SELECT * FROM decks WHERE id = ?', id);
}

export async function createDeck(db: SQLiteDatabase, input: DeckInput): Promise<number> {
  const result = await db.runAsync(
    'INSERT INTO decks (name, format, notes) VALUES (?, ?, ?)',
    clean(input.name),
    clean(input.format),
    clean(input.notes)
  );
  return result.lastInsertRowId;
}

export async function updateDeck(db: SQLiteDatabase, id: number, input: DeckInput): Promise<void> {
  await db.runAsync(
    'UPDATE decks SET name = ?, format = ?, notes = ? WHERE id = ?',
    clean(input.name),
    clean(input.format),
    clean(input.notes),
    id
  );
}

export async function deleteDeck(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM matches WHERE deck_id = ?', id);
    await db.runAsync(
      'DELETE FROM sideboard_guide_entries WHERE version_id IN (SELECT id FROM deck_versions WHERE deck_id = ?)',
      id
    );
    await db.runAsync('DELETE FROM deck_versions WHERE deck_id = ?', id);
    await db.runAsync('DELETE FROM decks WHERE id = ?', id);
  });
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
    ORDER BY v.version_number DESC
  `,
    deckId
  );
}

export async function getVersion(db: SQLiteDatabase, id: number): Promise<DeckVersion | null> {
  return db.getFirstAsync<DeckVersion>('SELECT * FROM deck_versions WHERE id = ?', id);
}

export async function getLatestVersion(db: SQLiteDatabase, deckId: number): Promise<DeckVersion | null> {
  return db.getFirstAsync<DeckVersion>(
    'SELECT * FROM deck_versions WHERE deck_id = ? ORDER BY version_number DESC LIMIT 1',
    deckId
  );
}

export async function createVersion(
  db: SQLiteDatabase,
  deckId: number,
  input: VersionInput,
  options: { copyGuideFromVersionId?: number | null } = {}
): Promise<number> {
  let newId = 0;
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ next: number }>(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS next FROM deck_versions WHERE deck_id = ?',
      deckId
    );
    const result = await db.runAsync(
      'INSERT INTO deck_versions (deck_id, version_number, label, moxfield_url, decklist, notes) VALUES (?, ?, ?, ?, ?, ?)',
      deckId,
      row?.next ?? 1,
      clean(input.label),
      clean(input.moxfield_url),
      input.decklist.trim(),
      clean(input.notes)
    );
    newId = result.lastInsertRowId;
    if (options.copyGuideFromVersionId) {
      await db.runAsync(
        `INSERT INTO sideboard_guide_entries (version_id, opponent_deck, cards_in, cards_out, notes)
         SELECT ?, opponent_deck, cards_in, cards_out, notes
         FROM sideboard_guide_entries WHERE version_id = ? ORDER BY id`,
        newId,
        options.copyGuideFromVersionId
      );
    }
  });
  return newId;
}

export async function updateVersion(db: SQLiteDatabase, id: number, input: VersionInput): Promise<void> {
  await db.runAsync(
    'UPDATE deck_versions SET label = ?, moxfield_url = ?, decklist = ?, notes = ? WHERE id = ?',
    clean(input.label),
    clean(input.moxfield_url),
    input.decklist.trim(),
    clean(input.notes),
    id
  );
}

/** Deletes a version. Fails (returns false) when matches still reference it. */
export async function deleteVersion(db: SQLiteDatabase, id: number): Promise<boolean> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM matches WHERE version_id = ?', id);
  if ((row?.n ?? 0) > 0) return false;
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM sideboard_guide_entries WHERE version_id = ?', id);
    await db.runAsync('DELETE FROM deck_versions WHERE id = ?', id);
  });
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
    SELECT g.*, d.id AS deck_id, d.name AS deck_name, v.version_number, v.label AS version_label
    FROM sideboard_guide_entries g
    JOIN deck_versions v ON v.id = g.version_id
    JOIN decks d ON d.id = v.deck_id
    WHERE g.opponent_deck = ? COLLATE NOCASE
    ORDER BY d.name COLLATE NOCASE ASC, v.version_number DESC
  `,
    clean(opponentDeck)
  );
}

export async function createGuideEntry(db: SQLiteDatabase, versionId: number, input: GuideEntryInput): Promise<number> {
  const result = await db.runAsync(
    'INSERT INTO sideboard_guide_entries (version_id, opponent_deck, cards_in, cards_out, notes) VALUES (?, ?, ?, ?, ?)',
    versionId,
    clean(input.opponent_deck),
    input.cards_in.trim(),
    input.cards_out.trim(),
    clean(input.notes)
  );
  return result.lastInsertRowId;
}

export async function updateGuideEntry(db: SQLiteDatabase, id: number, input: GuideEntryInput): Promise<void> {
  await db.runAsync(
    'UPDATE sideboard_guide_entries SET opponent_deck = ?, cards_in = ?, cards_out = ?, notes = ? WHERE id = ?',
    clean(input.opponent_deck),
    input.cards_in.trim(),
    input.cards_out.trim(),
    clean(input.notes),
    id
  );
}

export async function deleteGuideEntry(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM sideboard_guide_entries WHERE id = ?', id);
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

const MATCH_SELECT = `
  SELECT m.*, d.name AS deck_name, v.version_number, v.label AS version_label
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

export async function getMatch(db: SQLiteDatabase, id: number): Promise<MatchWithContext | null> {
  return db.getFirstAsync<MatchWithContext>(`${MATCH_SELECT} WHERE m.id = ?`, id);
}

export async function createMatch(db: SQLiteDatabase, deckId: number, input: MatchInput): Promise<number> {
  const result = await db.runAsync(
    `INSERT INTO matches
      (deck_id, version_id, opponent_name, event, opponent_deck, game_wins, game_losses, game_draws, play_draw, notes, sideboarded, played_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    deckId,
    input.version_id,
    clean(input.opponent_name),
    clean(input.event),
    clean(input.opponent_deck),
    input.game_wins,
    input.game_losses,
    input.game_draws,
    input.play_draw,
    input.notes.trim(),
    input.sideboarded.trim(),
    input.played_at
  );
  return result.lastInsertRowId;
}

export async function updateMatch(db: SQLiteDatabase, id: number, input: MatchInput): Promise<void> {
  await db.runAsync(
    `UPDATE matches SET
      version_id = ?, opponent_name = ?, event = ?, opponent_deck = ?,
      game_wins = ?, game_losses = ?, game_draws = ?, play_draw = ?, notes = ?, sideboarded = ?, played_at = ?
     WHERE id = ?`,
    input.version_id,
    clean(input.opponent_name),
    clean(input.event),
    clean(input.opponent_deck),
    input.game_wins,
    input.game_losses,
    input.game_draws,
    input.play_draw,
    input.notes.trim(),
    input.sideboarded.trim(),
    input.played_at,
    id
  );
}

export async function deleteMatch(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM matches WHERE id = ?', id);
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
