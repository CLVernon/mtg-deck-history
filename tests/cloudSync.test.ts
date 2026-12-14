import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backupToRows, changedSince, CloudClient, CloudError, formatLinkCode, normalizeLinkCode, rowsToBackup, type SyncRow } from '../lib/cloudSync.ts';
import { mergeBackups } from '../lib/merge.ts';
import { valid } from './fixtures.ts';

describe('link codes', () => {
  it('normalizes what a person types and formats what a screen shows', () => {
    assert.equal(normalizeLinkCode(' abcd-efgh '), 'ABCDEFGH');
    assert.equal(normalizeLinkCode('abco efgi'), 'ABC0EFG1');
    assert.equal(formatLinkCode('abcdefgh'), 'ABCD-EFGH');
    assert.equal(formatLinkCode('abc'), 'ABC');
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
  type Call = { url: string; init: RequestInit };
  const fake = (reply: (call: Call) => { status: number; body: unknown }, calls: Call[]) => async (url: string, init?: RequestInit) => {
    const call = { url, init: init ?? {} };
    calls.push(call);
    const { status, body } = reply(call);
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };

  it('sends the session token and does one sync request with the push and the cursor', async () => {
    const calls: Call[] = [];
    const client = new CloudClient(
      { url: 'https://sync.example', token: 'session' },
      fake(({ url }) => (url.endsWith('/sync') ? { status: 200, body: { rows: [], next: 7, more: false, accepted: 1 } } : { status: 404, body: { error: 'Not found' } }), calls)
    );
    const row: SyncRow = { kind: 'deck', uid: 'd1', updated_at: '2026-12-01T00:00:00Z', deleted: 0, payload: '{}' };
    const result = await client.sync({ device: 'dev-a', cursor: 3, push: [row] });
    assert.equal(result.next, 7);
    assert.equal(result.accepted, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://sync.example/sync');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal((calls[0].init.headers as Record<string, string>).Authorization, 'Bearer session');
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), { device: 'dev-a', cursor: 3, push: [row] });
  });

  it('sends no token before sign-in and passes the server message through', async () => {
    const calls: Call[] = [];
    const client = new CloudClient({ url: 'https://sync.example' }, fake(() => ({ status: 403, body: { error: 'Passkeys only work from the app’s own address.' } }), calls));
    await assert.rejects(client.loginOptions(), (e: unknown) => e instanceof CloudError && e.status === 403 && /own address/.test(e.message));
    assert.equal((calls[0].init.headers as Record<string, string>).Authorization, undefined);
  });

  it('passes a full-account answer through unchanged', async () => {
    const full = new CloudClient({ url: 'https://sync.example', token: 't' }, fake(() => ({ status: 413, body: { error: 'Your account is full: it holds 25,000 rows.' } }), []));
    await assert.rejects(full.sync({ device: 'd', cursor: 0, push: [] }), (e: unknown) => e instanceof CloudError && e.status === 413 && e.message === 'Your account is full: it holds 25,000 rows.');
  });

  it('explains an expired session and tolerates non-JSON answers', async () => {
    const expired = new CloudClient({ url: 'https://sync.example', token: 'old' }, fake(() => ({ status: 401, body: { error: 'Your sign-in expired.' } }), []));
    await assert.rejects(expired.me(), (e: unknown) => e instanceof CloudError && e.status === 401 && /expired.*Sign in again/s.test(e.message));
    const html = new CloudClient({ url: 'https://sync.example', token: 't' }, fake(() => ({ status: 200, body: '<html>' }), []));
    await assert.rejects(html.me(), /did not answer with JSON/);
  });
});
