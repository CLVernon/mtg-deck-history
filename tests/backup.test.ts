import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backupContentHash, backupFileName, parseBackup, summarizeBackup } from '../lib/backup.ts';
import { valid } from './fixtures.ts';


describe('parseBackup', () => {
  it('accepts a valid format 2 backup and summarizes it', () => {
    const b = parseBackup(JSON.stringify(valid()));
    assert.deepEqual(b, valid());
    assert.deepEqual(summarizeBackup(b), { decks: 1, versions: 1, guideEntries: 1, matches: 1, exportedAt: '2026-12-13T10:00:00.000Z' });
  });

  it('upgrades a format 1 backup to uids', () => {
    const legacy = {
      app: 'mtg-deck-history',
      format: 1,
      exported_at: '2026-12-13T10:00:00.000Z',
      decks: [{ id: 7, name: 'Boros Energy', format: 'Modern', notes: '', created_at: '2026-12-01T00:00:00Z' }],
      deck_versions: [{ id: 3, deck_id: 7, version_number: 1, label: '', moxfield_url: '', decklist: '', notes: '', created_at: '2026-12-01T00:00:00Z' }],
      sideboard_guide_entries: [],
      matches: [
        { id: 9, deck_id: 7, version_id: 3, opponent_name: 'Alice', event: '', opponent_deck: '', game_wins: 2, game_losses: 0, game_draws: 0, notes: '', sideboarded: '', played_at: '2026-12-05', created_at: '2026-12-05T20:00:00Z' },
      ],
    };
    const b = parseBackup(JSON.stringify(legacy));
    assert.equal(b.format, 2);
    assert.equal(b.decks[0].uid, 'legacy-deck-7');
    assert.equal(b.deck_versions[0].deck_uid, 'legacy-deck-7');
    assert.equal(b.matches[0].version_uid, 'legacy-version-3');
    assert.equal(b.matches[0].updated_at, '2026-12-05T20:00:00Z');
    assert.equal(b.matches[0].play_draw, '');
    assert.deepEqual(b.tombstones, []);
  });

  it('defaults mtgo to paper for files written before the flag existed, and reads true/1', () => {
    const raw = JSON.parse(JSON.stringify(valid())) as { matches: Record<string, unknown>[] };
    delete raw.matches[0].mtgo;
    assert.equal(parseBackup(JSON.stringify(raw)).matches[0].mtgo, 0);
    raw.matches[0].mtgo = true;
    assert.equal(parseBackup(JSON.stringify(raw)).matches[0].mtgo, 1);
    raw.matches[0].mtgo = 1;
    assert.equal(parseBackup(JSON.stringify(raw)).matches[0].mtgo, 1);
  });
  it('normalizes an unknown play_draw to empty', () => {
    const raw = valid();
    (raw.matches[0] as { play_draw: string }).play_draw = 'something';
    assert.equal(parseBackup(JSON.stringify(raw)).matches[0].play_draw, '');
  });

  it('defaults archetype and minor_number for format 2 files written before they existed', () => {
    const v = valid();
    const { archetype: _dropped, ...deck } = v.decks[0];
    const { minor_number: _minor, ...version } = v.deck_versions[0];
    const b = parseBackup(JSON.stringify({ ...v, decks: [deck], deck_versions: [version] }));
    assert.equal(b.decks[0].archetype, '');
    assert.equal(b.deck_versions[0].minor_number, 0);
  });

  it('defaults per-game notes for files written before they existed', () => {
    const v = valid();
    const { game1_notes: _g1, game2_notes: _g2, game3_notes: _g3, ...match } = v.matches[0];
    const b = parseBackup(JSON.stringify({ ...v, matches: [match] }));
    assert.deepEqual([b.matches[0].game1_notes, b.matches[0].game2_notes, b.matches[0].game3_notes], ['', '', '']);
  });

  it('rejects non-JSON, other apps, and unknown formats', () => {
    assert.throws(() => parseBackup('nope'), /not valid JSON/);
    assert.throws(() => parseBackup(JSON.stringify({ app: 'other' })), /not an MTG Deck History backup/);
    assert.throws(() => parseBackup(JSON.stringify({ ...valid(), format: 3 })), /format 3/);
  });

  it('rejects dangling references, duplicates and malformed fields', () => {
    const dangling = valid();
    dangling.matches[0].version_uid = 'nope';
    assert.throws(() => parseBackup(JSON.stringify(dangling)), /Match m1 refers/);

    const dup = valid();
    dup.decks.push({ ...dup.decks[0] });
    assert.throws(() => parseBackup(JSON.stringify(dup)), /duplicate deck/);

    const bad = valid();
    (bad.matches[0] as { game_wins: unknown }).game_wins = '2';
    assert.throws(() => parseBackup(JSON.stringify(bad)), /invalid "game_wins"/);

    const noUid = valid();
    (noUid.decks[0] as { uid?: string }).uid = undefined;
    assert.throws(() => parseBackup(JSON.stringify(noUid)), /missing "uid"/);
  });
});

describe('backupContentHash', () => {
  it('ignores exported_at and row order but notices data changes', () => {
    const a = backupContentHash(valid());
    assert.equal(backupContentHash({ ...valid(), exported_at: '2027-01-01T00:00:00Z' }), a);
    const reordered = valid();
    reordered.decks.push({ ...reordered.decks[0], uid: 'd0', name: 'Other' });
    const swapped = { ...reordered, decks: [...reordered.decks].reverse() };
    assert.equal(backupContentHash(reordered), backupContentHash(swapped));
    assert.notEqual(backupContentHash(reordered), a);
    assert.match(a, /^[0-9a-f]{8}$/);
  });
});

describe('backupFileName', () => {
  it('uses the export date', () => {
    assert.equal(backupFileName('2026-12-13T10:00:00.000Z'), 'mtg-deck-history-2026-12-13.json');
  });
});
