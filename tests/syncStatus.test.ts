import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatAgo, syncSummary, type SyncStatusLike } from '../lib/syncStatus';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();
const base: SyncStatusLike = { state: 'idle', dirty: false, lastSyncedAt: at(5) };

describe('relative time', () => {
  it('rounds to the nearest sensible unit', () => {
    assert.equal(formatAgo(at(0), NOW), 'just now');
    assert.equal(formatAgo(at(5), NOW), '5 min ago');
    assert.equal(formatAgo(at(3 * 60), NOW), '3 h ago');
    assert.equal(formatAgo(at(26 * 60), NOW), 'yesterday');
    assert.equal(formatAgo(at(4 * 24 * 60), NOW), '4 days ago');
  });
  it('falls back to the date after a week and leaves junk alone', () => {
    assert.equal(formatAgo(at(30 * 24 * 60), NOW), new Date(NOW - 30 * 24 * 60 * 60_000).toLocaleDateString());
    assert.equal(formatAgo('nonsense', NOW), 'nonsense');
  });
});

describe('menu sync summary', () => {
  it('says when sync is not set up', () => {
    assert.equal(syncSummary({ ...base, state: 'off' }, NOW), 'Not set up');
  });
  it('tells a failure that retries from one that waits for the user', () => {
    assert.equal(syncSummary({ ...base, state: 'error' }, NOW), 'Sync failed, will retry · last synced 5 min ago');
    assert.equal(syncSummary({ ...base, state: 'error', needsUser: true }, NOW), 'Sync paused, needs you · last synced 5 min ago');
  });
  it('shows the last sync time when healthy, and pending changes', () => {
    assert.equal(syncSummary(base, NOW), 'Connected · last synced 5 min ago');
    assert.equal(syncSummary({ ...base, dirty: true }, NOW), 'Changes waiting · last synced 5 min ago');
    assert.equal(syncSummary({ ...base, lastSyncedAt: null }, NOW), 'Connected · never synced');
  });
  it('reports activity, offline and failure states', () => {
    assert.equal(syncSummary({ ...base, state: 'syncing' }, NOW), 'Syncing…');
    assert.equal(syncSummary({ ...base, state: 'offline' }, NOW), 'Offline · last synced 5 min ago');
    assert.equal(syncSummary({ ...base, state: 'offline', dirty: true }, NOW), 'Offline · changes waiting · last synced 5 min ago');
    assert.equal(syncSummary({ ...base, state: 'error' }, NOW), 'Sync failed, will retry · last synced 5 min ago');
  });
});
