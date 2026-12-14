import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Backup, BackupMatch, BackupVersion } from '../lib/backup.ts';
import { mergeBackups } from '../lib/merge.ts';
import { valid } from './fixtures.ts';

const NOW = '2026-12-20T00:00:00.000Z';
const match = (uid: string, updated_at: string, extra: Partial<BackupMatch> = {}): BackupMatch => ({
  ...valid().matches[0],
  uid,
  created_at: updated_at,
  updated_at,
  ...extra,
});
const version = (uid: string, version_number: number, created_at: string, minor_number = 0): BackupVersion => ({
  ...valid().deck_versions[0],
  uid,
  version_number,
  minor_number,
  created_at,
  updated_at: created_at,
});
const withMatches = (b: Backup, matches: BackupMatch[]): Backup => ({ ...b, matches });

describe('mergeBackups', () => {
  it('keeps rows that exist on only one side', () => {
    const local = withMatches(valid(), [match('a', '2026-12-10T00:00:00Z')]);
    const remote = withMatches(valid(), [match('b', '2026-12-11T00:00:00Z')]);
    const r = mergeBackups(local, remote, NOW);
    assert.deepEqual(r.merged.matches.map((m) => m.uid), ['a', 'b']);
    assert.equal(r.added, 1);
    assert.equal(r.localChanged, true);
    assert.equal(r.remoteChanged, true);
  });

  it('lets the newer edit win and local win ties', () => {
    const local = withMatches(valid(), [match('a', '2026-12-10T00:00:00Z', { notes: 'local' }), match('b', '2026-12-10T00:00:00Z', { notes: 'local' })]);
    const remote = withMatches(valid(), [match('a', '2026-12-12T00:00:00Z', { notes: 'remote' }), match('b', '2026-12-10T00:00:00Z', { notes: 'remote' })]);
    const r = mergeBackups(local, remote, NOW);
    const notes = Object.fromEntries(r.merged.matches.map((m) => [m.uid, m.notes]));
    assert.deepEqual(notes, { a: 'remote', b: 'local' });
    assert.equal(r.updated, 1);
  });

  it('applies tombstones across devices and lets later edits resurrect', () => {
    const base = valid();
    const local = withMatches(base, [match('gone', '2026-12-10T00:00:00Z'), match('edited', '2026-12-15T00:00:00Z')]);
    const remote: Backup = {
      ...withMatches(base, [match('edited', '2026-12-10T00:00:00Z')]),
      tombstones: [
        ...base.tombstones,
        { uid: 'gone', kind: 'match', deleted_at: '2026-12-11T00:00:00Z' },
        { uid: 'edited', kind: 'match', deleted_at: '2026-12-12T00:00:00Z' },
      ],
    };
    const r = mergeBackups(local, remote, NOW);
    assert.deepEqual(r.merged.matches.map((m) => m.uid), ['edited']);
    assert.equal(r.deleted, 1);
    assert.deepEqual(
      r.merged.tombstones.map((t) => t.uid),
      ['gone', 'm0']
    );
  });

  it('drops children whose parent was deleted', () => {
    const local = valid();
    const remote: Backup = { ...valid(), decks: [], deck_versions: [], sideboard_guide_entries: [], matches: [], tombstones: [{ uid: 'd1', kind: 'deck', deleted_at: '2026-12-19T00:00:00Z' }] };
    const r = mergeBackups(local, remote, NOW);
    assert.equal(r.merged.decks.length, 0);
    assert.equal(r.merged.deck_versions.length, 0);
    assert.equal(r.merged.sideboard_guide_entries.length, 0);
    assert.equal(r.merged.matches.length, 0);
  });

  it('renumbers versions created with the same number on two devices', () => {
    const local: Backup = { ...valid(), deck_versions: [version('v1', 1, '2026-12-01T00:00:00Z'), version('vA', 2, '2026-12-10T00:00:00Z')] };
    const remote: Backup = { ...valid(), deck_versions: [version('v1', 1, '2026-12-01T00:00:00Z'), version('vB', 2, '2026-12-09T00:00:00Z')] };
    const r = mergeBackups(local, remote, NOW);
    const numbers = Object.fromEntries(r.merged.deck_versions.map((v) => [v.uid, `${v.version_number}.${v.minor_number}`]));
    assert.deepEqual(numbers, { v1: '1.0', vB: '2.0', vA: '2.1' });
    assert.equal(r.merged.deck_versions.find((v) => v.uid === 'vA')?.updated_at, NOW);
  });

  it('renumbers clashing minor versions past the highest existing point release', () => {
    const local: Backup = { ...valid(), deck_versions: [version('v1', 1, '2026-12-01T00:00:00Z'), version('vA', 1, '2026-12-10T00:00:00Z', 1), version('vC', 1, '2026-12-11T00:00:00Z', 2)] };
    const remote: Backup = { ...valid(), deck_versions: [version('v1', 1, '2026-12-01T00:00:00Z'), version('vB', 1, '2026-12-09T00:00:00Z', 1)] };
    const r = mergeBackups(local, remote, NOW);
    const numbers = Object.fromEntries(r.merged.deck_versions.map((v) => [v.uid, `${v.version_number}.${v.minor_number}`]));
    assert.deepEqual(numbers, { v1: '1.0', vB: '1.1', vA: '1.2', vC: '1.3' });
  });

  it('is a no-op for identical copies and converges after one round', () => {
    const same = mergeBackups(valid(), valid(), NOW);
    assert.equal(same.localChanged, false);
    assert.equal(same.remoteChanged, false);

    const local = withMatches(valid(), [match('a', '2026-12-10T00:00:00Z')]);
    const remote = withMatches(valid(), [match('b', '2026-12-11T00:00:00Z')]);
    const first = mergeBackups(local, remote, NOW).merged;
    const again = mergeBackups(remote, first, NOW);
    assert.equal(again.remoteChanged, false);
    assert.equal(again.localChanged, true);
  });
});

describe('mergeBackups tie-break on content', () => {
  const full = { ...valid().decks[0], uid: 'd1', colors: 'UB', key_card: 'Urza, Lord High Artificer', key_card_image: 'https://img/urza.jpg', updated_at: '2026-12-14T10:17:10.910Z' };
  const stripped = { ...full, colors: '', key_card: '', key_card_image: '' };
  const withDecks = (b: Backup, decks: Backup['decks']): Backup => ({ ...b, decks, deck_versions: [], matches: [], sideboard_guide_entries: [] });

  it('keeps the fuller copy when timestamps tie and re-stamps it so it propagates', () => {
    const r = mergeBackups(withDecks(valid(), [stripped]), withDecks(valid(), [full]), NOW);
    assert.equal(r.merged.decks[0].key_card, full.key_card);
    assert.equal(r.merged.decks[0].colors, 'UB');
    assert.equal(r.merged.decks[0].updated_at, NOW);
    assert.equal(r.updated, 1);
    assert.equal(r.localChanged, true);
    assert.equal(r.remoteChanged, true);
  });

  it('keeps the local fuller copy too, and the other side then takes it as the newer row', () => {
    const r = mergeBackups(withDecks(valid(), [full]), withDecks(valid(), [stripped]), NOW);
    assert.equal(r.merged.decks[0].key_card, full.key_card);
    assert.equal(r.merged.decks[0].updated_at, NOW);
    assert.equal(r.updated, 0);
    assert.equal(r.remoteChanged, true);
    const again = mergeBackups(withDecks(valid(), [stripped]), r.merged, '2026-12-21T00:00:00.000Z');
    assert.equal(again.merged.decks[0].key_card, full.key_card);
    assert.equal(again.merged.decks[0].updated_at, NOW);
  });

  it('leaves identical copies alone', () => {
    const r = mergeBackups(withDecks(valid(), [full]), withDecks(valid(), [{ ...full }]), NOW);
    assert.equal(r.merged.decks[0].updated_at, full.updated_at);
    assert.equal(r.localChanged, false);
    assert.equal(r.remoteChanged, false);
  });
});
