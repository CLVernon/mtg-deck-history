import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backupFileName, parseBackup, summarizeBackup } from '../lib/backup.ts';

const valid = () => ({
  app: 'mtg-deck-history',
  format: 1,
  exported_at: '2026-12-13T10:00:00.000Z',
  decks: [{ id: 1, name: 'Boros Energy', format: 'Modern', notes: '', created_at: '2026-12-01T00:00:00Z' }],
  deck_versions: [
    { id: 1, deck_id: 1, version_number: 1, label: '', moxfield_url: '', decklist: '', notes: '', created_at: '2026-12-01T00:00:00Z' },
  ],
  sideboard_guide_entries: [
    { id: 1, version_id: 1, opponent_deck: 'Amulet Titan', cards_in: '+2 Wear // Tear', cards_out: '', notes: '', created_at: '2026-12-01T00:00:00Z' },
  ],
  matches: [
    {
      id: 1,
      deck_id: 1,
      version_id: 1,
      opponent_name: 'Alice',
      event: 'FNM',
      opponent_deck: 'Amulet Titan',
      game_wins: 2,
      game_losses: 1,
      game_draws: 0,
      play_draw: 'play',
      notes: '',
      sideboarded: '',
      played_at: '2026-12-05',
      created_at: '2026-12-05T20:00:00Z',
    },
  ],
});

describe('parseBackup', () => {
  it('accepts a valid backup and summarizes it', () => {
    const b = parseBackup(JSON.stringify(valid()));
    assert.equal(b.matches[0].play_draw, 'play');
    assert.deepEqual(summarizeBackup(b), { decks: 1, versions: 1, guideEntries: 1, matches: 1, exportedAt: '2026-12-13T10:00:00.000Z' });
  });

  it('normalizes an unknown play_draw to empty', () => {
    const raw = valid();
    (raw.matches[0] as { play_draw: string }).play_draw = 'something';
    assert.equal(parseBackup(JSON.stringify(raw)).matches[0].play_draw, '');
  });

  it('rejects non-JSON, other apps, and other formats', () => {
    assert.throws(() => parseBackup('nope'), /not valid JSON/);
    assert.throws(() => parseBackup(JSON.stringify({ app: 'other' })), /not an MTG Deck History backup/);
    assert.throws(() => parseBackup(JSON.stringify({ ...valid(), format: 2 })), /format 2/);
  });

  it('rejects dangling references', () => {
    const raw = valid();
    raw.matches[0].version_id = 99;
    assert.throws(() => parseBackup(JSON.stringify(raw)), /Match 1 refers/);
  });

  it('rejects malformed numeric fields', () => {
    const raw = valid();
    (raw.matches[0] as { game_wins: unknown }).game_wins = '2';
    assert.throws(() => parseBackup(JSON.stringify(raw)), /invalid "game_wins"/);
  });
});

describe('backupFileName', () => {
  it('uses the export date', () => {
    assert.equal(backupFileName('2026-12-13T10:00:00.000Z'), 'mtg-deck-history-2026-12-13.json');
  });
});
