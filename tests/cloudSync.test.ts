import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backupToRows, changedSince, CloudClient, CloudError, normalizeWorkerUrl, rowsToBackup, type SyncRow } from '../lib/cloudSync.ts';
import { mergeBackups } from '../lib/merge.ts';
import { valid } from './fixtures.ts';

describe('normalizeWorkerUrl', () => {
  it('accepts a host or a URL and strips trailing slashes', () => {
    assert.equal(normalizeWorkerUrl(' mtg-sync.alice.workers.dev '), 'https://mtg-sync.alice.workers.dev');
    assert.equal(normalizeWorkerUrl('https://mtg-sync.alice.workers.dev/'), 'https://mtg-sync.alice.workers.dev');
    assert.equal(normalizeWorkerUrl('http://localhost:8787/api/'), 'http://localhost:8787/api');
    assert.equal(normalizeWorkerUrl(''), null);
    assert.equal(normalizeWorkerUrl('ftp://x'), null);
  });
});

describe('rows and backups', () => {
  it('round-trips a backup through sync rows, tombstones included', () => {
    const b = valid();
    b.tombstones = [{ uid: 'm9', kind: 'match', deleted_at: '2026-12-02T00:00:00Z' }];
    const rows = backupToRows(b);
    assert.equal(rows.length, b.decks.length + b.deck_versions.length + b.sideboard_guide_entries.length + b.matches.length + 1);
    const tomb = rows.find((r) => r.deleted === 1)!;
    assert.deepEqual(tomb, { kind: 'match', uid: 'm9', updated_at: '2026-12-02T00:00:00Z', deleted: 1, payload: '{}' });
    const back = rowsToBackup(rows, b.exported_at);
    assert.deepEqual(back.decks, b.decks);
    assert.deepEqual(back.deck_versions, b.deck_versions);
    assert.deepEqual(back.sideboard_guide_entries, b.sideboard_guide_entries);
    assert.deepEqual(back.matches, b.matches);
    assert.deepEqual(back.tombstones, b.tombstones);
  });

  it('drops rows whose payload is not valid JSON', () => {
    const rows: SyncRow[] = [{ kind: 'deck', uid: 'x', updated_at: '2026-12-01T00:00:00Z', deleted: 0, payload: '{not json' }];
    assert.deepEqual(rowsToBackup(rows).decks, []);
  });

  it('selects rows changed after a stamp and skips echoes of what was just pulled', () => {
    const b = valid();
    b.decks[0].updated_at = '2026-12-20T00:00:00Z';
    b.tombstones = [{ uid: 'm9', kind: 'match', deleted_at: '2026-12-21T00:00:00Z' }];
    assert.equal(changedSince(b, null).length, backupToRows(b).length);
    const recent = changedSince(b, '2026-12-15T00:00:00Z');
    assert.deepEqual(recent.map((r) => `${r.kind}:${r.uid}`), ['deck:d1', 'match:m9']);
    const pulled: SyncRow[] = [{ kind: 'deck', uid: 'd1', updated_at: '2026-12-20T00:00:00Z', deleted: 0, payload: JSON.stringify(b.decks[0]) }];
    assert.deepEqual(changedSince(b, '2026-12-15T00:00:00Z', pulled).map((r) => r.uid), ['m9']);
  });

  it('merges a partial pull with the existing merge rules', () => {
    const local = valid();
    const remoteDeck = { ...local.decks[0], name: 'Boros Energy (renamed elsewhere)', updated_at: '2026-12-09T00:00:00Z' };
    const pulled: SyncRow[] = [
      { kind: 'deck', uid: 'd1', updated_at: remoteDeck.updated_at, deleted: 0, payload: JSON.stringify(remoteDeck) },
      { kind: 'guide', uid: 'g1', updated_at: '2026-12-09T00:00:00Z', deleted: 1, payload: '{}' },
    ];
    const result = mergeBackups(local, rowsToBackup(pulled));
    assert.equal(result.merged.decks[0].name, remoteDeck.name);
    assert.equal(result.merged.sideboard_guide_entries.length, 0);
    // Rows the pull did not mention are untouched.
    assert.deepEqual(result.merged.matches, local.matches);
    assert.equal(result.updated, 1);
    assert.equal(result.deleted, 1);
    assert.equal(result.localChanged, true);
  });

  it('accepts a pull that holds only a match for a deck this device already has', () => {
    const local = valid();
    const match = { ...local.matches[0], uid: 'm-remote', opponent_name: 'Bob', updated_at: '2026-12-09T00:00:00Z' };
    const pulled: SyncRow[] = [{ kind: 'match', uid: match.uid, updated_at: match.updated_at, deleted: 0, payload: JSON.stringify(match) }];
    const partial = rowsToBackup(pulled);
    assert.equal(partial.decks.length, 0);
    assert.equal(partial.matches.length, 1);
    const result = mergeBackups(local, partial);
    assert.ok(result.merged.matches.some((m) => m.uid === 'm-remote' && m.opponent_name === 'Bob'));
    assert.equal(result.added, 1);
  });

  it('drops a pulled match whose deck is unknown everywhere', () => {
    const local = valid();
    const match = { ...local.matches[0], uid: 'm-orphan', deck_uid: 'nope', updated_at: '2026-12-09T00:00:00Z' };
    const pulled: SyncRow[] = [{ kind: 'match', uid: match.uid, updated_at: match.updated_at, deleted: 0, payload: JSON.stringify(match) }];
    const result = mergeBackups(local, rowsToBackup(pulled));
    assert.ok(!result.merged.matches.some((m) => m.uid === 'm-orphan'));
  });
});

describe('CloudClient', () => {
  type Call = { url: string; init?: RequestInit };
  const fake = (handler: (url: string, init?: RequestInit) => { status: number; body?: unknown }, calls: Call[]) => async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status });
  };

  it('sends the bearer token, pulls pages and pushes rows', async () => {
    const calls: Call[] = [];
    const client = new CloudClient(
      { url: 'https://sync.example', token: 'secret' },
      fake((url) => (url.includes('/pull') ? { status: 200, body: { rows: [], next: 7, more: false } } : { status: 200, body: { accepted: 1, seq: 8 } }), calls)
    );
    const page = await client.pull(3, 'dev1');
    assert.deepEqual(page, { rows: [], next: 7, more: false });
    assert.equal(calls[0].url, 'https://sync.example/pull?since=3&device=dev1&limit=500');
    assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'Bearer secret');
    assert.equal(calls[0].init?.cache, 'no-store');
    const pushed = await client.push('dev1', [{ kind: 'deck', uid: 'd1', updated_at: 'x', deleted: 0, payload: '{}' }]);
    assert.equal(pushed.seq, 8);
    assert.equal(calls[1].init?.method, 'POST');
    assert.equal(JSON.parse(calls[1].init?.body as string).device, 'dev1');
  });

  it('explains auth and address problems', async () => {
    const calls: Call[] = [];
    const bad = new CloudClient({ url: 'https://sync.example', token: 'wrong' }, fake(() => ({ status: 401, body: { error: 'Unauthorized' } }), calls));
    await assert.rejects(bad.health(), (e: unknown) => e instanceof CloudError && e.status === 401 && /token does not match/.test(e.message));
    const html = new CloudClient({ url: 'https://sync.example', token: 't' }, async () => new Response('<html>', { status: 200 }));
    await assert.rejects(html.health(), /did not answer with JSON/);
  });
});
