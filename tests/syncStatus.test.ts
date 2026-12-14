import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { syncSummary, type SyncStatusLike } from '../lib/syncStatus';

const base: SyncStatusLike = { state: 'idle', dirty: false };

describe('menu sync summary', () => {
  it('says when sync is not set up', () => {
    assert.equal(syncSummary({ ...base, state: 'off' }), 'Not set up');
  });
  it('reflects a healthy connection and pending changes', () => {
    assert.equal(syncSummary(base), 'Connected');
    assert.equal(syncSummary({ ...base, dirty: true }), 'Connected · changes waiting');
  });
  it('reports activity, offline and failure states', () => {
    assert.equal(syncSummary({ ...base, state: 'syncing' }), 'Syncing…');
    assert.equal(syncSummary({ ...base, state: 'offline' }), 'Offline');
    assert.equal(syncSummary({ ...base, state: 'offline', dirty: true }), 'Offline · changes waiting');
    assert.equal(syncSummary({ ...base, state: 'error' }), 'Last sync failed · will retry');
  });
});
