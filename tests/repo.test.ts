import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import { exportBackup } from '../lib/backup';
import type { CardData } from '../lib/cardData';
import { subscribeChanges, type ChangeKind } from '../lib/changes';
import { DECK_OPTIONS } from '../lib/deckOptions';
import {
  clearTombstones,
  createDeck,
  createGuideEntry,
  createMatch,
  createVersion,
  deleteDeck,
  deleteGuideEntry,
  deleteMatch,
  deleteVersion,
  findGuideEntry,
  getCachedCards,
  getDeck,
  getGuideEntry,
  getLatestVersion,
  getMatch,
  getVersion,
  listAllMatches,
  listDecklists,
  listDecks,
  listDeckSuggestions,
  listGuideEntries,
  listGuideEntriesForDeck,
  listGuideEntriesForOpponentDeck,
  listMatchesAround,
  listMatchesForDeck,
  listMatchesForEvent,
  listMatchesForOpponent,
  listMatchesForOpponentDeck,
  listNotedMatches,
  listOpponentDeckHistory,
  listSideboardedMatches,
  listSuggestions,
  listVersions,
  putCachedCards,
  renameEvent,
  setDeckArt,
  updateDeck,
  updateGuideEntry,
  updateMatch,
  updateVersion,
} from '../lib/repo';
import type { DeckInput, GuideEntryInput, MatchInput, TombstoneKind, VersionInput } from '../lib/types';
import { openMigratedDatabase, type TestDatabase } from './sqlite';

type Db = SQLiteDatabase & { raw: TestDatabase['raw'] };

async function open(): Promise<Db> {
  return (await openMigratedDatabase()) as unknown as Db;
}

const deckInput = (over: Partial<DeckInput> = {}): DeckInput => ({
  name: 'Boros Energy',
  format: 'Modern',
  archetype: 'Aggro',
  notes: '',
  colors: 'RW',
  key_card: '',
  key_card_image: '',
  ...over,
});
const versionInput = (over: Partial<VersionInput> = {}): VersionInput => ({ label: '', moxfield_url: '', decklist: '', notes: '', ...over });
const guideInput = (over: Partial<GuideEntryInput> = {}): GuideEntryInput => ({ opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt', notes: '', ...over });
const matchInput = (version_id: number, over: Partial<MatchInput> = {}): MatchInput => ({
  version_id,
  opponent_name: 'Alice',
  event: 'FNM',
  event_uid: 'ev-fnm',
  opponent_deck: 'Amulet Titan',
  game_wins: 2,
  game_losses: 0,
  game_draws: 0,
  play_draw: 'play',
  notes: '',
  game1_notes: '',
  game2_notes: '',
  game3_notes: '',
  sideboarded: '',
  played_at: '2026-12-05',
  ...over,
});

const UID = /^[0-9a-f]{32}$/;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const count = (db: Db, table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const tombstones = (db: Db) => (db.raw.prepare('SELECT uid, kind FROM tombstones ORDER BY uid').all() as { uid: string; kind: TombstoneKind }[]).map((r) => ({ ...r }));
/** Sets created_at by hand so "most recently used" orderings do not depend on the clock. */
const setCreated = (db: Db, table: string, id: number, at: string) => db.raw.prepare(`UPDATE ${table} SET created_at = ? WHERE id = ?`).run(at, id);

/** Collects the change events emitted while `fn` runs. */
async function changesDuring(fn: () => Promise<unknown>): Promise<ChangeKind[]> {
  const kinds: ChangeKind[] = [];
  const stop = subscribeChanges((k) => kinds.push(k));
  try {
    await fn();
  } finally {
    stop();
  }
  return kinds;
}

const card = (name: string, over: Partial<CardData> = {}): CardData => ({
  name_key: name.toLowerCase(),
  name,
  type_line: 'Instant',
  mana_cost: '{R}',
  mana_value: 1,
  colors: 'R',
  color_identity: 'R',
  keywords: [],
  oracle_text: '',
  legalities: { modern: 'legal' },
  image_small: '',
  image_normal: '',
  fetched_at: '2026-12-17T00:00:00.000Z',
  ...over,
});

// ---------------------------------------------------------------------------

describe('decks', () => {
  it('createDeck without a version stores trimmed fields, a uid and timestamps', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput({ name: '  Boros Energy ', format: ' Modern', notes: ' n ', key_card: ' Guide of Souls ', key_card_image: ' http://img ' }));
    const deck = (await getDeck(db, id))!;
    assert.equal(deck.name, 'Boros Energy');
    assert.equal(deck.format, 'Modern');
    assert.equal(deck.archetype, 'Aggro');
    assert.equal(deck.notes, 'n');
    assert.equal(deck.key_card, 'Guide of Souls');
    assert.equal(deck.key_card_image, 'http://img');
    assert.match(deck.uid, UID);
    assert.equal(deck.updated_at, deck.created_at);
    assert.equal(count(db, 'deck_versions'), 0);
    assert.equal(await getLatestVersion(db, id), null);
  });

  it('createDeck normalises the colour identity into WUBRG order', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput({ colors: 'gwr' }));
    assert.equal((await getDeck(db, id))!.colors, 'WRG');
    const colourless = await createDeck(db, deckInput({ name: 'Tron', colors: 'c' }));
    assert.equal((await getDeck(db, colourless))!.colors, 'C');
  });

  it('createDeck with a first version creates v1 in the same step', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput({ label: 'RCQ list', decklist: '4 Lightning Bolt' }));
    const latest = (await getLatestVersion(db, id))!;
    assert.equal(latest.version_number, 1);
    assert.equal(latest.minor_number, 0);
    assert.equal(latest.label, 'RCQ list');
    assert.equal(latest.decklist, '4 Lightning Bolt');
    assert.equal(latest.deck_id, id);
    assert.match(latest.uid, UID);
  });

  it('createDeck emits one local change', async () => {
    const db = await open();
    assert.deepEqual(await changesDuring(() => createDeck(db, deckInput(), versionInput())), ['local']);
  });

  it('getDeck returns null for an unknown id', async () => {
    const db = await open();
    assert.equal(await getDeck(db, 42), null);
  });

  it('updateDeck changes every field and bumps updated_at', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput());
    const before = (await getDeck(db, id))!;
    await sleep(5);
    const kinds = await changesDuring(() => updateDeck(db, id, deckInput({ name: 'Mardu Energy', format: 'Pioneer', archetype: 'Midrange', notes: 'new', colors: 'rbw', key_card: 'Ajani', key_card_image: 'img' })));
    assert.deepEqual(kinds, ['local']);
    const after = (await getDeck(db, id))!;
    assert.equal(after.name, 'Mardu Energy');
    assert.equal(after.format, 'Pioneer');
    assert.equal(after.archetype, 'Midrange');
    assert.equal(after.notes, 'new');
    assert.equal(after.colors, 'WBR');
    assert.equal(after.key_card, 'Ajani');
    assert.equal(after.key_card_image, 'img');
    assert.equal(after.uid, before.uid);
    assert.equal(after.created_at, before.created_at);
    assert.ok(after.updated_at > before.updated_at, 'updated_at moved forward');
  });

  it('setDeckArt stores only the picture and bumps updated_at', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput({ key_card: 'Guide of Souls' }));
    const before = (await getDeck(db, id))!;
    await sleep(5);
    await setDeckArt(db, id, ' https://cards.scryfall.io/art.jpg ');
    const after = (await getDeck(db, id))!;
    assert.equal(after.key_card_image, 'https://cards.scryfall.io/art.jpg');
    assert.equal(after.key_card, 'Guide of Souls');
    assert.ok(after.updated_at > before.updated_at);
  });

  it('listDecks orders by most recently played, decks never played last, then by name', async () => {
    const db = await open();
    const old = await createDeck(db, deckInput({ name: 'Old Deck' }), versionInput());
    const fresh = await createDeck(db, deckInput({ name: 'fresh deck' }), versionInput());
    const neverB = await createDeck(db, deckInput({ name: 'burn' }), versionInput());
    const neverA = await createDeck(db, deckInput({ name: 'Affinity' }), versionInput());
    await createMatch(db, old, matchInput((await getLatestVersion(db, old))!.id, { played_at: '2026-01-01' }));
    await createMatch(db, fresh, matchInput((await getLatestVersion(db, fresh))!.id, { played_at: '2026-12-01' }));
    const names = (await listDecks(db)).map((d) => d.name);
    assert.deepEqual(names, ['fresh deck', 'Old Deck', 'Affinity', 'burn']);
    assert.ok([neverA, neverB].every((id) => id > 0));
  });

  it('listDecks summarises the current version record and the all-time record', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput({ label: 'first' }));
    const v1 = (await getLatestVersion(db, id))!.id;
    await createMatch(db, id, matchInput(v1, { game_wins: 2, game_losses: 1, played_at: '2026-11-01' }));
    await createMatch(db, id, matchInput(v1, { game_wins: 0, game_losses: 2, played_at: '2026-11-02' }));
    await createMatch(db, id, matchInput(v1, { game_wins: 1, game_losses: 1, played_at: '2026-11-03' }));
    const v2 = await createVersion(db, id, versionInput({ label: 'second' }));
    await createMatch(db, id, matchInput(v2, { game_wins: 2, game_losses: 0, played_at: '2026-12-04' }));
    const [d] = await listDecks(db);
    assert.equal(d.version_count, 2);
    assert.equal(d.match_count, 4);
    assert.equal(d.match_wins, 2);
    assert.equal(d.match_losses, 1);
    assert.equal(d.match_draws, 1);
    assert.equal(d.latest_version_number, 2);
    assert.equal(d.latest_minor_number, 0);
    assert.equal(d.latest_version_label, 'second');
    assert.equal(d.latest_match_count, 1);
    assert.equal(d.latest_match_wins, 1);
    assert.equal(d.latest_match_losses, 0);
    assert.equal(d.latest_match_draws, 0);
    assert.equal(d.last_played, '2026-12-04');
  });

  it('listDecks treats a minor version as newer than its major', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput({ label: 'v1' }));
    const v11 = await createVersion(db, id, versionInput({ label: 'v1.1' }), { kind: 'minor' });
    await createMatch(db, id, matchInput(v11));
    const [d] = await listDecks(db);
    assert.equal(d.latest_version_number, 1);
    assert.equal(d.latest_minor_number, 1);
    assert.equal(d.latest_version_label, 'v1.1');
    assert.equal(d.latest_match_count, 1);
  });

  it('listDecks reports a deck with no version or matches with nulls and zeros', async () => {
    const db = await open();
    await createDeck(db, deckInput());
    const [d] = await listDecks(db);
    assert.equal(d.version_count, 0);
    assert.equal(d.match_count, 0);
    assert.equal(d.latest_version_number, null);
    assert.equal(d.latest_version_label, null);
    assert.equal(d.latest_match_count, 0);
    assert.equal(d.last_played, null);
  });

  it('deleteDeck removes the deck, its versions, guide entries and matches, leaving a tombstone for each', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!;
    const v2id = await createVersion(db, id, versionInput());
    const g = await createGuideEntry(db, v1.id, guideInput());
    const m = await createMatch(db, id, matchInput(v2id));
    const other = await createDeck(db, deckInput({ name: 'Other' }), versionInput());
    const guideUid = (await getGuideEntry(db, g))!.uid;
    const matchUid = (await getMatch(db, m))!.uid;
    const deckUid = (await getDeck(db, id))!.uid;
    const v2uid = (await getVersion(db, v2id))!.uid;

    const kinds = await changesDuring(() => deleteDeck(db, id));
    assert.deepEqual(kinds, ['local']);
    assert.equal(await getDeck(db, id), null);
    assert.deepEqual(await listVersions(db, id), []);
    assert.equal(await getGuideEntry(db, g), null);
    assert.equal(await getMatch(db, m), null);
    assert.equal((await listDecks(db)).map((d) => d.id).join(), String(other));
    assert.equal((await listVersions(db, other)).length, 1, 'the other deck keeps its version');

    const expected = [
      { uid: deckUid, kind: 'deck' },
      { uid: v1.uid, kind: 'version' },
      { uid: v2uid, kind: 'version' },
      { uid: guideUid, kind: 'guide' },
      { uid: matchUid, kind: 'match' },
    ].sort((a, b) => a.uid.localeCompare(b.uid));
    assert.deepEqual(tombstones(db), expected);
    const backup = await exportBackup(db);
    assert.equal(backup.tombstones.length, 5, 'the tombstones travel in the backup used for sync');
    assert.ok(backup.tombstones.every((t) => t.deleted_at > ''));
  });
});

// ---------------------------------------------------------------------------

describe('versions', () => {
  it('createVersion numbers a major change v2 and a minor one v1.1, after the highest existing', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const minor = await createVersion(db, id, versionInput({ label: 'tweak' }), { kind: 'minor' });
    assert.deepEqual([(await getVersion(db, minor))!.version_number, (await getVersion(db, minor))!.minor_number], [1, 1]);
    const minor2 = await createVersion(db, id, versionInput(), { kind: 'minor' });
    assert.deepEqual([(await getVersion(db, minor2))!.version_number, (await getVersion(db, minor2))!.minor_number], [1, 2]);
    const major = await createVersion(db, id, versionInput());
    assert.deepEqual([(await getVersion(db, major))!.version_number, (await getVersion(db, major))!.minor_number], [2, 0]);
    const minorOfMajor = await createVersion(db, id, versionInput(), { kind: 'minor' });
    assert.deepEqual([(await getVersion(db, minorOfMajor))!.version_number, (await getVersion(db, minorOfMajor))!.minor_number], [2, 1]);
    assert.equal((await getLatestVersion(db, id))!.id, minorOfMajor);
  });

  it('createVersion on a deck without versions starts at v1', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput());
    const v = await createVersion(db, id, versionInput(), { kind: 'minor' });
    assert.deepEqual([(await getVersion(db, v))!.version_number, (await getVersion(db, v))!.minor_number], [1, 0]);
  });

  it('createVersion trims the label and link, keeps the list text, and emits a change', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput());
    let v = 0;
    const kinds = await changesDuring(async () => {
      v = await createVersion(db, id, versionInput({ label: ' Post-ban ', moxfield_url: ' https://moxfield.com/x ', decklist: '\n4 Lightning Bolt\n', notes: ' n ' }));
    });
    assert.deepEqual(kinds, ['local']);
    const row = (await getVersion(db, v))!;
    assert.equal(row.label, 'Post-ban');
    assert.equal(row.moxfield_url, 'https://moxfield.com/x');
    assert.equal(row.decklist, '4 Lightning Bolt');
    assert.equal(row.notes, 'n');
    assert.match(row.uid, UID);
    assert.equal(row.updated_at, row.created_at);
  });

  it('createVersion with copyGuideFromVersionId copies every plan with fresh uids', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Burn', notes: 'race' }));
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Amulet Titan' }));
    const v2 = await createVersion(db, id, versionInput(), { copyGuideFromVersionId: v1 });
    const copied = await listGuideEntries(db, v2);
    const original = await listGuideEntries(db, v1);
    assert.deepEqual(
      copied.map((g) => [g.opponent_deck, g.cards_in, g.cards_out, g.notes]),
      original.map((g) => [g.opponent_deck, g.cards_in, g.cards_out, g.notes])
    );
    assert.ok(copied.every((g) => UID.test(g.uid)));
    assert.equal(new Set([...copied, ...original].map((g) => g.uid)).size, 4, 'copies have their own uids');
    assert.ok(copied.every((g) => g.version_id === v2));
    assert.equal((await listVersions(db, id)).find((v) => v.id === v2)!.guide_count, 2);
  });

  it('createVersion without copying starts with an empty guide', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    await createGuideEntry(db, (await getLatestVersion(db, id))!.id, guideInput());
    const v2 = await createVersion(db, id, versionInput(), { copyGuideFromVersionId: null });
    assert.deepEqual(await listGuideEntries(db, v2), []);
  });

  it('listVersions lists newest first with match and guide counts', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput({ label: 'one' }));
    const v1 = (await getLatestVersion(db, id))!.id;
    const v11 = await createVersion(db, id, versionInput({ label: 'one point one' }), { kind: 'minor' });
    const v2 = await createVersion(db, id, versionInput({ label: 'two' }));
    await createMatch(db, id, matchInput(v1));
    await createMatch(db, id, matchInput(v1));
    await createGuideEntry(db, v11, guideInput());
    const list = await listVersions(db, id);
    assert.deepEqual(
      list.map((v) => [v.id, v.label, v.match_count, v.guide_count]),
      [
        [v2, 'two', 0, 0],
        [v11, 'one point one', 0, 1],
        [v1, 'one', 2, 0],
      ]
    );
  });

  it('listVersions only shows the deck asked for', async () => {
    const db = await open();
    const a = await createDeck(db, deckInput({ name: 'A' }), versionInput());
    const b = await createDeck(db, deckInput({ name: 'B' }), versionInput());
    assert.equal((await listVersions(db, a)).length, 1);
    assert.equal((await listVersions(db, b)).length, 1);
    assert.notEqual((await listVersions(db, a))[0].id, (await listVersions(db, b))[0].id);
  });

  it('getVersion returns null for an unknown id', async () => {
    const db = await open();
    assert.equal(await getVersion(db, 9), null);
  });

  it('updateVersion changes the fields, keeps the number and bumps updated_at', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const before = (await getLatestVersion(db, id))!;
    await sleep(5);
    const kinds = await changesDuring(() => updateVersion(db, before.id, versionInput({ label: 'Renamed', moxfield_url: 'https://x', decklist: '60 Island', notes: 'hm' })));
    assert.deepEqual(kinds, ['local']);
    const after = (await getVersion(db, before.id))!;
    assert.equal(after.label, 'Renamed');
    assert.equal(after.moxfield_url, 'https://x');
    assert.equal(after.decklist, '60 Island');
    assert.equal(after.notes, 'hm');
    assert.equal(after.version_number, before.version_number);
    assert.equal(after.uid, before.uid);
    assert.ok(after.updated_at > before.updated_at);
  });

  it('deleteVersion refuses while matches use it', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    await createMatch(db, id, matchInput(v1));
    assert.equal(await deleteVersion(db, v1), false);
    assert.notEqual(await getVersion(db, v1), null);
    assert.deepEqual(tombstones(db), []);
  });

  it('deleteVersion removes the version and its guide entries with tombstones', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!;
    const v2 = await createVersion(db, id, versionInput());
    const g = await createGuideEntry(db, v2, guideInput());
    const gUid = (await getGuideEntry(db, g))!.uid;
    const v2Uid = (await getVersion(db, v2))!.uid;
    assert.equal(await deleteVersion(db, v2), true);
    assert.equal(await getVersion(db, v2), null);
    assert.equal(await getGuideEntry(db, g), null);
    assert.equal((await getLatestVersion(db, id))!.id, v1.id);
    assert.deepEqual(
      tombstones(db),
      [
        { uid: gUid, kind: 'guide' },
        { uid: v2Uid, kind: 'version' },
      ].sort((a, b) => a.uid.localeCompare(b.uid))
    );
  });
});

// ---------------------------------------------------------------------------

describe('sideboard guide', () => {
  it('createGuideEntry stores a plan with a uid and getGuideEntry reads it back', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    let g = 0;
    const kinds = await changesDuring(async () => {
      g = await createGuideEntry(db, v1, guideInput({ opponent_deck: ' Amulet Titan ', cards_in: '\n+2 Blood Moon\n', cards_out: '-2 Lightning Bolt ', notes: ' race ' }));
    });
    assert.deepEqual(kinds, ['local']);
    const entry = (await getGuideEntry(db, g))!;
    assert.equal(entry.version_id, v1);
    assert.equal(entry.opponent_deck, 'Amulet Titan');
    assert.equal(entry.cards_in, '+2 Blood Moon');
    assert.equal(entry.cards_out, '-2 Lightning Bolt');
    assert.equal(entry.notes, 'race');
    assert.match(entry.uid, UID);
    assert.equal(entry.updated_at, entry.created_at);
    assert.equal(await getGuideEntry(db, g + 1), null);
  });

  it('listGuideEntries sorts a version\'s plans by opponent deck, case-insensitively', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'tron' }));
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Amulet Titan' }));
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Burn' }));
    assert.deepEqual((await listGuideEntries(db, v1)).map((g) => g.opponent_deck), ['Amulet Titan', 'Burn', 'tron']);
  });

  it('findGuideEntry matches the opponent deck ignoring case and spacing, and nothing for a blank name', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const g = await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Amulet Titan' }));
    assert.equal((await findGuideEntry(db, v1, 'amulet titan'))!.id, g);
    assert.equal((await findGuideEntry(db, v1, '  AMULET TITAN '))!.id, g);
    assert.equal(await findGuideEntry(db, v1, 'Burn'), null);
    assert.equal(await findGuideEntry(db, v1, '   '), null);
    const v2 = await createVersion(db, id, versionInput());
    assert.equal(await findGuideEntry(db, v2, 'Amulet Titan'), null, 'plans belong to one version');
  });

  it('listGuideEntriesForOpponentDeck gathers plans across decks, by deck name then newest version', async () => {
    const db = await open();
    const z = await createDeck(db, deckInput({ name: 'Zoo' }), versionInput({ label: 'z1' }));
    const a = await createDeck(db, deckInput({ name: 'amulet hate' }), versionInput({ label: 'a1' }));
    const z1 = (await getLatestVersion(db, z))!.id;
    const z2 = await createVersion(db, z, versionInput({ label: 'z2' }));
    const a1 = (await getLatestVersion(db, a))!.id;
    await createGuideEntry(db, z1, guideInput({ opponent_deck: 'Amulet Titan' }));
    await createGuideEntry(db, z2, guideInput({ opponent_deck: 'amulet titan' }));
    await createGuideEntry(db, a1, guideInput({ opponent_deck: 'AMULET TITAN' }));
    await createGuideEntry(db, a1, guideInput({ opponent_deck: 'Burn' }));
    const plans = await listGuideEntriesForOpponentDeck(db, ' Amulet Titan ');
    assert.deepEqual(
      plans.map((p) => [p.deck_name, p.version_label, p.version_number]),
      [
        ['amulet hate', 'a1', 1],
        ['Zoo', 'z2', 2],
        ['Zoo', 'z1', 1],
      ]
    );
    assert.equal(plans[0].deck_id, a);
    assert.equal(plans[0].minor_number, 0);
  });

  it('listGuideEntriesForDeck lists every version\'s plans, newest version first then by opponent', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput({ label: 'one' }));
    const other = await createDeck(db, deckInput({ name: 'Other' }), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const v2 = await createVersion(db, id, versionInput({ label: 'two' }));
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Tron' }));
    await createGuideEntry(db, v2, guideInput({ opponent_deck: 'burn' }));
    await createGuideEntry(db, v2, guideInput({ opponent_deck: 'Amulet Titan' }));
    await createGuideEntry(db, (await getLatestVersion(db, other))!.id, guideInput({ opponent_deck: 'Elsewhere' }));
    const plans = await listGuideEntriesForDeck(db, id);
    assert.deepEqual(
      plans.map((p) => [p.version_label, p.opponent_deck]),
      [
        ['two', 'Amulet Titan'],
        ['two', 'burn'],
        ['one', 'Tron'],
      ]
    );
    assert.ok(plans.every((p) => p.deck_id === id && p.deck_name === 'Boros Energy'));
  });

  it('updateGuideEntry rewrites the plan and bumps updated_at', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const g = await createGuideEntry(db, (await getLatestVersion(db, id))!.id, guideInput());
    const before = (await getGuideEntry(db, g))!;
    await sleep(5);
    const kinds = await changesDuring(() => updateGuideEntry(db, g, guideInput({ opponent_deck: 'Burn', cards_in: '+3 Kor Firewalker', cards_out: '-3 Thoughtseize', notes: 'life matters' })));
    assert.deepEqual(kinds, ['local']);
    const after = (await getGuideEntry(db, g))!;
    assert.equal(after.opponent_deck, 'Burn');
    assert.equal(after.cards_in, '+3 Kor Firewalker');
    assert.equal(after.cards_out, '-3 Thoughtseize');
    assert.equal(after.notes, 'life matters');
    assert.equal(after.uid, before.uid);
    assert.ok(after.updated_at > before.updated_at);
  });

  it('deleteGuideEntry removes the plan and leaves a guide tombstone', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const g = await createGuideEntry(db, v1, guideInput());
    const keep = await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Burn' }));
    const uid = (await getGuideEntry(db, g))!.uid;
    const kinds = await changesDuring(() => deleteGuideEntry(db, g));
    assert.deepEqual(kinds, ['local']);
    assert.equal(await getGuideEntry(db, g), null);
    assert.equal((await listGuideEntries(db, v1)).map((e) => e.id).join(), String(keep));
    assert.deepEqual(tombstones(db), [{ uid, kind: 'guide' }]);
  });
});

// ---------------------------------------------------------------------------

describe('matches', () => {
  it('createMatch stores every field trimmed, with a uid, and getMatch adds the deck and version context', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput({ label: 'RCQ list' }));
    const v1 = (await getLatestVersion(db, id))!.id;
    let m = 0;
    const kinds = await changesDuring(async () => {
      m = await createMatch(
        db,
        id,
        matchInput(v1, {
          opponent_name: ' Alice ',
          event: ' FNM ',
          opponent_deck: ' Amulet Titan ',
          game_wins: 2,
          game_losses: 1,
          game_draws: 0,
          play_draw: 'draw',
          notes: ' overall ',
          game1_notes: ' g1 ',
          game2_notes: 'g2',
          game3_notes: ' g3',
          sideboarded: '+2 Blood Moon\n-2 Lightning Bolt\n',
        })
      );
    });
    assert.deepEqual(kinds, ['local']);
    const match = (await getMatch(db, m))!;
    assert.equal(match.deck_id, id);
    assert.equal(match.version_id, v1);
    assert.equal(match.opponent_name, 'Alice');
    assert.equal(match.event, 'FNM');
    assert.equal(match.event_uid, 'ev-fnm');
    assert.equal(match.opponent_deck, 'Amulet Titan');
    assert.equal(match.game_wins, 2);
    assert.equal(match.game_losses, 1);
    assert.equal(match.game_draws, 0);
    assert.equal(match.play_draw, 'draw');
    assert.equal(match.notes, 'overall');
    assert.equal(match.game1_notes, 'g1');
    assert.equal(match.game2_notes, 'g2');
    assert.equal(match.game3_notes, 'g3');
    assert.equal(match.sideboarded, '+2 Blood Moon\n-2 Lightning Bolt');
    assert.equal(match.played_at, '2026-12-05');
    assert.match(match.uid, UID);
    assert.equal(match.updated_at, match.created_at);
    assert.equal(match.deck_name, 'Boros Energy');
    assert.equal(match.version_number, 1);
    assert.equal(match.minor_number, 0);
    assert.equal(match.version_label, 'RCQ list');
    assert.equal(await getMatch(db, m + 1), null);
  });

  it('createMatch and updateMatch drop the event id when the event name is blank', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const m = await createMatch(db, id, matchInput(v1, { event: '  ', event_uid: 'should-go' }));
    assert.equal((await getMatch(db, m))!.event_uid, '');
    await updateMatch(db, m, matchInput(v1, { event: 'FNM', event_uid: 'kept' }));
    assert.equal((await getMatch(db, m))!.event_uid, 'kept');
    await updateMatch(db, m, matchInput(v1, { event: '', event_uid: 'dropped' }));
    assert.equal((await getMatch(db, m))!.event_uid, '');
  });

  it('updateMatch rewrites the match, can move it to another version, and bumps updated_at', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const v2 = await createVersion(db, id, versionInput({ label: 'two' }));
    const m = await createMatch(db, id, matchInput(v1));
    const before = (await getMatch(db, m))!;
    await sleep(5);
    const kinds = await changesDuring(() =>
      updateMatch(db, m, matchInput(v2, { opponent_name: 'Bob', event: 'RCQ', event_uid: 'ev-rcq', opponent_deck: 'Burn', game_wins: 0, game_losses: 2, play_draw: '', notes: 'lost', played_at: '2026-12-06', sideboarded: '+1 X' }))
    );
    assert.deepEqual(kinds, ['local']);
    const after = (await getMatch(db, m))!;
    assert.equal(after.version_id, v2);
    assert.equal(after.version_label, 'two');
    assert.equal(after.opponent_name, 'Bob');
    assert.equal(after.event, 'RCQ');
    assert.equal(after.event_uid, 'ev-rcq');
    assert.equal(after.opponent_deck, 'Burn');
    assert.equal(after.game_wins, 0);
    assert.equal(after.game_losses, 2);
    assert.equal(after.play_draw, '');
    assert.equal(after.notes, 'lost');
    assert.equal(after.played_at, '2026-12-06');
    assert.equal(after.sideboarded, '+1 X');
    assert.equal(after.uid, before.uid);
    assert.equal(after.created_at, before.created_at);
    assert.ok(after.updated_at > before.updated_at);
  });

  it('deleteMatch removes the row and leaves a match tombstone', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const m = await createMatch(db, id, matchInput(v1));
    const keep = await createMatch(db, id, matchInput(v1));
    const uid = (await getMatch(db, m))!.uid;
    const kinds = await changesDuring(() => deleteMatch(db, m));
    assert.deepEqual(kinds, ['local']);
    assert.equal(await getMatch(db, m), null);
    assert.equal((await listMatchesForDeck(db, id)).map((x) => x.id).join(), String(keep));
    assert.deepEqual(tombstones(db), [{ uid, kind: 'match' }]);
  });

  it('listMatchesForDeck lists newest played first (latest logged first within a day), optionally one version', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const other = await createDeck(db, deckInput({ name: 'Other' }), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const v2 = await createVersion(db, id, versionInput());
    const a = await createMatch(db, id, matchInput(v1, { played_at: '2026-12-01' }));
    const b = await createMatch(db, id, matchInput(v2, { played_at: '2026-12-03' }));
    const c = await createMatch(db, id, matchInput(v1, { played_at: '2026-12-03' }));
    const d = await createMatch(db, id, matchInput(v2, { played_at: '2026-12-02' }));
    await createMatch(db, other, matchInput((await getLatestVersion(db, other))!.id, { played_at: '2026-12-09' }));
    assert.deepEqual((await listMatchesForDeck(db, id)).map((m) => m.id), [c, b, d, a]);
    assert.deepEqual((await listMatchesForDeck(db, id, v1)).map((m) => m.id), [c, a]);
    assert.deepEqual((await listMatchesForDeck(db, id, v2)).map((m) => m.id), [b, d]);
    assert.deepEqual((await listMatchesForDeck(db, id, null)).map((m) => m.id), [c, b, d, a]);
  });

  it('listAllMatches spans every deck, newest first, with each deck\'s name', async () => {
    const db = await open();
    const a = await createDeck(db, deckInput({ name: 'A' }), versionInput());
    const b = await createDeck(db, deckInput({ name: 'B' }), versionInput());
    await createMatch(db, a, matchInput((await getLatestVersion(db, a))!.id, { played_at: '2026-12-01' }));
    await createMatch(db, b, matchInput((await getLatestVersion(db, b))!.id, { played_at: '2026-12-02' }));
    assert.deepEqual((await listAllMatches(db)).map((m) => m.deck_name), ['B', 'A']);
  });

  it('listMatchesForEvent finds matches by stored event id, or by name + day for matches without one', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const a = await createMatch(db, id, matchInput(v1, { event: 'FNM', event_uid: 'ev-1', played_at: '2026-12-05' }));
    const b = await createMatch(db, id, matchInput(v1, { event: 'FNM', event_uid: 'ev-1', played_at: '2026-12-06' }));
    await createMatch(db, id, matchInput(v1, { event: 'FNM', event_uid: 'ev-2', played_at: '2026-12-05' }));
    const legacy = await createMatch(db, id, matchInput(v1, { event: 'Old FNM', event_uid: '', played_at: '2026-11-07' }));
    const casual = await createMatch(db, id, matchInput(v1, { event: 'Casual night', event_uid: '', played_at: '2026-11-01' }));
    assert.deepEqual((await listMatchesForEvent(db, 'ev-1')).map((m) => m.id), [b, a]);
    assert.deepEqual((await listMatchesForEvent(db, 'old fnm|2026-11-07')).map((m) => m.id), [legacy]);
    assert.deepEqual((await listMatchesForEvent(db, 'casual night')).map((m) => m.id), [casual]);
    assert.deepEqual(await listMatchesForEvent(db, ''), []);
    assert.deepEqual(await listMatchesForEvent(db, 'nope'), []);
  });

  it('listMatchesAround returns the matches of a date range plus every casual match, newest logged first', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const inRange1 = await createMatch(db, id, matchInput(v1, { event: 'FNM', played_at: '2026-12-01' }));
    const inRange2 = await createMatch(db, id, matchInput(v1, { event: 'RCQ', played_at: '2026-12-07' }));
    await createMatch(db, id, matchInput(v1, { event: 'Old', played_at: '2026-11-30' }));
    await createMatch(db, id, matchInput(v1, { event: 'Future', played_at: '2026-12-08' }));
    const casual = await createMatch(db, id, matchInput(v1, { event: 'Casual Modern', event_uid: 'ev-c', played_at: '2026-01-01' }));
    setCreated(db, 'matches', inRange1, '2026-12-01T10:00:00.000Z');
    setCreated(db, 'matches', inRange2, '2026-12-07T10:00:00.000Z');
    setCreated(db, 'matches', casual, '2026-12-03T10:00:00.000Z');
    assert.deepEqual((await listMatchesAround(db, '2026-12-01', '2026-12-07')).map((m) => m.id), [inRange2, casual, inRange1]);
  });

  it('renameEvent renames every given match, trims the name, bumps updated_at and returns how many changed', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const a = await createMatch(db, id, matchInput(v1, { event: 'FNM', event_uid: 'ev-1' }));
    const b = await createMatch(db, id, matchInput(v1, { event: 'FNM', event_uid: 'ev-1' }));
    const other = await createMatch(db, id, matchInput(v1, { event: 'FNM', event_uid: 'ev-2' }));
    const before = (await getMatch(db, a))!;
    await sleep(5);
    let changed = 0;
    const kinds = await changesDuring(async () => {
      changed = await renameEvent(db, [a, b], '  Friday Night Magic ');
    });
    assert.deepEqual(kinds, ['local']);
    assert.equal(changed, 2);
    assert.equal((await getMatch(db, a))!.event, 'Friday Night Magic');
    assert.equal((await getMatch(db, b))!.event, 'Friday Night Magic');
    assert.equal((await getMatch(db, a))!.event_uid, 'ev-1', 'the event keeps its identity');
    assert.ok((await getMatch(db, a))!.updated_at > before.updated_at, 'renamed rows sync as edits');
    assert.equal((await getMatch(db, other))!.event, 'FNM', 'other events are untouched');
    assert.equal((await listMatchesForEvent(db, 'ev-1')).length, 2);
  });

  it('renameEvent with no matches changes nothing and emits nothing', async () => {
    const db = await open();
    let changed = -1;
    const kinds = await changesDuring(async () => {
      changed = await renameEvent(db, [], 'X');
    });
    assert.equal(changed, 0);
    assert.deepEqual(kinds, []);
  });

  it('listMatchesForOpponent and listMatchesForOpponentDeck match names ignoring case and surrounding spaces', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const a = await createMatch(db, id, matchInput(v1, { opponent_name: 'Alice', opponent_deck: 'Amulet Titan', played_at: '2026-12-01' }));
    const b = await createMatch(db, id, matchInput(v1, { opponent_name: 'ALICE', opponent_deck: 'amulet titan', played_at: '2026-12-02' }));
    await createMatch(db, id, matchInput(v1, { opponent_name: 'Bob', opponent_deck: 'Burn', played_at: '2026-12-03' }));
    assert.deepEqual((await listMatchesForOpponent(db, ' alice ')).map((m) => m.id), [b, a]);
    assert.deepEqual((await listMatchesForOpponentDeck(db, ' AMULET TITAN')).map((m) => m.id), [b, a]);
    assert.deepEqual(await listMatchesForOpponent(db, 'Carol'), []);
    assert.deepEqual(await listMatchesForOpponentDeck(db, 'Tron'), []);
  });

  it('listNotedMatches returns this deck\'s matches against a deck that carry any note, newest first, leaving one out', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const other = await createDeck(db, deckInput({ name: 'Other' }), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const withNotes = await createMatch(db, id, matchInput(v1, { notes: 'close', played_at: '2026-12-01' }));
    const withG2 = await createMatch(db, id, matchInput(v1, { game2_notes: 'flooded', played_at: '2026-12-02' }));
    const withG3 = await createMatch(db, id, matchInput(v1, { game3_notes: 'topdeck', opponent_deck: 'AMULET TITAN', played_at: '2026-12-03' }));
    const withG1 = await createMatch(db, id, matchInput(v1, { game1_notes: 'mull', played_at: '2026-12-04' }));
    await createMatch(db, id, matchInput(v1, { notes: '   ', played_at: '2026-12-05' }));
    await createMatch(db, id, matchInput(v1, { notes: 'other deck', opponent_deck: 'Burn', played_at: '2026-12-05' }));
    await createMatch(db, other, matchInput((await getLatestVersion(db, other))!.id, { notes: 'my other deck', played_at: '2026-12-06' }));
    assert.deepEqual((await listNotedMatches(db, id, 'amulet titan')).map((m) => m.id), [withG1, withG3, withG2, withNotes]);
    assert.deepEqual((await listNotedMatches(db, id, 'Amulet Titan', withG1)).map((m) => m.id), [withG3, withG2, withNotes]);
    assert.deepEqual(await listNotedMatches(db, id, '  '), []);
  });

  it('listSideboardedMatches returns this deck\'s matches against a deck that recorded sideboarding, newest first, leaving one out', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const a = await createMatch(db, id, matchInput(v1, { sideboarded: '+2 Blood Moon', played_at: '2026-12-01' }));
    const b = await createMatch(db, id, matchInput(v1, { sideboarded: '+1 X', opponent_deck: 'amulet TITAN', played_at: '2026-12-02' }));
    await createMatch(db, id, matchInput(v1, { sideboarded: ' ', played_at: '2026-12-03' }));
    await createMatch(db, id, matchInput(v1, { sideboarded: '+1 Y', opponent_deck: 'Burn', played_at: '2026-12-04' }));
    assert.deepEqual((await listSideboardedMatches(db, id, 'Amulet Titan')).map((m) => m.id), [b, a]);
    assert.deepEqual((await listSideboardedMatches(db, id, 'Amulet Titan', b)).map((m) => m.id), [a]);
    assert.deepEqual(await listSideboardedMatches(db, id, ''), []);
  });

  it('listOpponentDeckHistory groups one opponent\'s decks with your record, most recently played first', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    await createMatch(db, id, matchInput(v1, { opponent_name: 'Alice', opponent_deck: 'Amulet Titan', game_wins: 2, game_losses: 0, played_at: '2026-12-01' }));
    await createMatch(db, id, matchInput(v1, { opponent_name: 'alice', opponent_deck: 'amulet titan', game_wins: 1, game_losses: 2, played_at: '2026-12-02' }));
    await createMatch(db, id, matchInput(v1, { opponent_name: 'Alice', opponent_deck: 'Burn', game_wins: 1, game_losses: 1, played_at: '2026-12-03' }));
    await createMatch(db, id, matchInput(v1, { opponent_name: 'Alice', opponent_deck: '', game_wins: 2, game_losses: 0, played_at: '2026-12-04' }));
    await createMatch(db, id, matchInput(v1, { opponent_name: 'Bob', opponent_deck: 'Tron', played_at: '2026-12-05' }));
    const history = await listOpponentDeckHistory(db, ' ALICE ');
    assert.deepEqual(
      history.map((h) => [h.opponent_deck.toLowerCase(), h.matches, h.wins, h.losses, h.last_played]),
      [
        ['burn', 1, 0, 0, '2026-12-03'],
        ['amulet titan', 2, 1, 1, '2026-12-02'],
      ]
    );
    assert.deepEqual(await listOpponentDeckHistory(db, ''), []);
    assert.deepEqual(await listOpponentDeckHistory(db, 'Nobody'), []);
  });
});

// ---------------------------------------------------------------------------

describe('suggestions', () => {
  it('listSuggestions offers distinct previous entries, most recently logged first, ignoring case', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const a = await createMatch(db, id, matchInput(v1, { opponent_name: 'Alice', event: 'FNM', opponent_deck: 'Amulet Titan' }));
    const b = await createMatch(db, id, matchInput(v1, { opponent_name: 'Bob', event: 'RCQ', opponent_deck: 'Burn' }));
    const c = await createMatch(db, id, matchInput(v1, { opponent_name: 'ALICE', event: 'fnm', opponent_deck: '' }));
    setCreated(db, 'matches', a, '2026-12-01T10:00:00.000Z');
    setCreated(db, 'matches', b, '2026-12-02T10:00:00.000Z');
    setCreated(db, 'matches', c, '2026-12-03T10:00:00.000Z');
    const names = await listSuggestions(db, 'opponent_name');
    assert.equal(names.length, 2);
    assert.equal(names[0].toLowerCase(), 'alice');
    assert.equal(names[1], 'Bob');
    const events = await listSuggestions(db, 'event');
    assert.equal(events.length, 2);
    assert.equal(events[0].toLowerCase(), 'fnm');
    assert.equal(events[1], 'RCQ');
    assert.deepEqual(await listSuggestions(db, 'opponent_deck'), ['Burn', 'Amulet Titan']);
  });

  it('listSuggestions for opponent decks adds names only used in sideboard guides, after the played ones', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    await createMatch(db, id, matchInput(v1, { opponent_deck: 'Burn' }));
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'BURN' }));
    await createGuideEntry(db, v1, guideInput({ opponent_deck: 'Tron' }));
    assert.deepEqual(await listSuggestions(db, 'opponent_deck'), ['Burn', 'Tron']);
  });

  it('listSuggestions is empty on a fresh database', async () => {
    const db = await open();
    assert.deepEqual(await listSuggestions(db, 'opponent_name'), []);
    assert.deepEqual(await listSuggestions(db, 'event'), []);
    assert.deepEqual(await listSuggestions(db, 'opponent_deck'), []);
  });

  it('listDeckSuggestions puts formats and archetypes already used first, then the built-in list without repeats', async () => {
    const db = await open();
    const a = await createDeck(db, deckInput({ name: 'A', format: 'cEDH', archetype: 'aggro' }));
    const b = await createDeck(db, deckInput({ name: 'B', format: 'modern', archetype: 'Tempo' }));
    db.raw.prepare("UPDATE decks SET updated_at = '2026-12-01T00:00:00.000Z' WHERE id = ?").run(a);
    db.raw.prepare("UPDATE decks SET updated_at = '2026-12-02T00:00:00.000Z' WHERE id = ?").run(b);
    const formats = await listDeckSuggestions(db, 'format');
    assert.deepEqual(formats.slice(0, 2), ['modern', 'cEDH']);
    assert.deepEqual(formats.slice(2), DECK_OPTIONS.format.filter((f) => f !== 'Modern'));
    const archetypes = await listDeckSuggestions(db, 'archetype');
    assert.deepEqual(archetypes.slice(0, 2), ['Tempo', 'aggro']);
    assert.deepEqual(archetypes.slice(2), DECK_OPTIONS.archetype.filter((a) => a !== 'Aggro' && a !== 'Tempo'));
  });

  it('listDeckSuggestions on a fresh database is the built-in list', async () => {
    const db = await open();
    assert.deepEqual(await listDeckSuggestions(db, 'format'), [...DECK_OPTIONS.format]);
    assert.deepEqual(await listDeckSuggestions(db, 'archetype'), [...DECK_OPTIONS.archetype]);
  });
});

// ---------------------------------------------------------------------------

describe('tombstones', () => {
  it('clearTombstones forgets every recorded deletion', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    await deleteMatch(db, await createMatch(db, id, matchInput(v1)));
    await deleteGuideEntry(db, await createGuideEntry(db, v1, guideInput()));
    assert.equal(count(db, 'tombstones'), 2);
    await clearTombstones(db);
    assert.equal(count(db, 'tombstones'), 0);
    assert.deepEqual((await exportBackup(db)).tombstones, []);
  });

  it('deleting a recreated uid replaces the earlier tombstone rather than duplicating it', async () => {
    const db = await open();
    const id = await createDeck(db, deckInput(), versionInput());
    const v1 = (await getLatestVersion(db, id))!.id;
    const m = await createMatch(db, id, matchInput(v1));
    const uid = (await getMatch(db, m))!.uid;
    await deleteMatch(db, m);
    db.raw.prepare("INSERT INTO matches (uid, deck_id, version_id, played_at, created_at, updated_at) VALUES (?, ?, ?, '2026-12-01', 'x', 'x')").run(uid, id, v1);
    const again = (db.raw.prepare('SELECT id FROM matches WHERE uid = ?').get(uid) as { id: number }).id;
    await deleteMatch(db, again);
    assert.deepEqual(tombstones(db), [{ uid, kind: 'match' }]);
  });
});

// ---------------------------------------------------------------------------

describe('card cache', () => {
  it('putCachedCards stores rows that getCachedCards reads back, missing keys simply absent', async () => {
    const db = await open();
    await putCachedCards(db, [card('Lightning Bolt', { keywords: ['Haste'], legalities: { modern: 'legal', standard: 'not_legal' } }), card('Mountain', { type_line: 'Basic Land — Mountain', mana_value: 0 })]);
    const rows = await getCachedCards(db, ['lightning bolt', 'mountain', 'nope']);
    assert.deepEqual(rows.map((r) => r.name).sort(), ['Lightning Bolt', 'Mountain']);
    const bolt = rows.find((r) => r.name_key === 'lightning bolt')!;
    assert.deepEqual(bolt.keywords, ['Haste']);
    assert.deepEqual(bolt.legalities, { modern: 'legal', standard: 'not_legal' });
    assert.equal(bolt.mana_value, 1);
    assert.deepEqual(await getCachedCards(db, []), []);
  });

  it('putCachedCards refreshes a row with the same key', async () => {
    const db = await open();
    await putCachedCards(db, [card('Lightning Bolt', { fetched_at: '2026-01-01T00:00:00.000Z' })]);
    await putCachedCards(db, [card('Lightning Bolt', { fetched_at: '2026-12-01T00:00:00.000Z', legalities: { modern: 'banned' } })]);
    const [row] = await getCachedCards(db, ['lightning bolt']);
    assert.equal(row.fetched_at, '2026-12-01T00:00:00.000Z');
    assert.equal(row.legalities.modern, 'banned');
    assert.equal(count(db, 'cards'), 1);
  });

  it('getCachedCards copes with more than a hundred keys at once', async () => {
    const db = await open();
    const names = Array.from({ length: 150 }, (_, i) => `Card ${i}`);
    await putCachedCards(db, names.map((n) => card(n)));
    assert.equal((await getCachedCards(db, names.map((n) => n.toLowerCase()))).length, 150);
  });

  it('putCachedCards with nothing is a no-op and the cache stays out of backups', async () => {
    const db = await open();
    await putCachedCards(db, []);
    await putCachedCards(db, [card('Lightning Bolt')]);
    const backup = await exportBackup(db);
    assert.ok(!('cards' in backup));
  });

  it('listDecklists returns only the versions with a list', async () => {
    const db = await open();
    const a = await createDeck(db, deckInput({ name: 'A' }), versionInput({ decklist: '4 Lightning Bolt' }));
    await createVersion(db, a, versionInput({ decklist: '   ' }));
    await createVersion(db, a, versionInput({ decklist: '60 Island' }));
    await createDeck(db, deckInput({ name: 'B' }), versionInput());
    assert.deepEqual((await listDecklists(db)).sort(), ['4 Lightning Bolt', '60 Island']);
  });
});
