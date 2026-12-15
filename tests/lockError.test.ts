import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isDatabaseLockedError } from '../lib/lockError.ts';

describe('database lock errors', () => {
  it('recognises the message the web worker relays for a taken OPFS handle', () => {
    assert.ok(isDatabaseLockedError(new Error('No modification allowed.')));
    assert.ok(isDatabaseLockedError(new Error('NoModificationAllowedError: ...')));
    assert.ok(isDatabaseLockedError(new Error('Access handle already exists')));
    assert.ok(isDatabaseLockedError(new Error('database is locked')));
    assert.ok(isDatabaseLockedError('SQLITE_BUSY'));
  });
  it('leaves other errors alone', () => {
    assert.ok(!isDatabaseLockedError(new Error('Failed to fetch')));
    assert.ok(!isDatabaseLockedError(new Error('no such table: decks')));
  });
});
