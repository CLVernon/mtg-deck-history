import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { compareVersionsDesc, nextVersionNumber, versionName, versionTitle, versionsPlayed } from '../lib/versions.ts';

describe('versions', () => {
  it('lists the versions some matches were played with, once each, in order', () => {
    assert.equal(
      versionsPlayed([
        { version_id: 3, version_number: 2, minor_number: 0 },
        { version_id: 2, version_number: 1, minor_number: 1 },
        { version_id: 3, version_number: 2, minor_number: 0 },
      ]),
      'v2, v1.1'
    );
    assert.equal(versionsPlayed([]), '');
  });

  it('names versions with a point only for minor releases', () => {
    assert.equal(versionName({ version_number: 1, minor_number: 0 }), 'v1');
    assert.equal(versionName({ version_number: 1, minor_number: 1 }), 'v1.1');
    assert.equal(versionName({ version_number: 3, minor_number: 12 }), 'v3.12');
    assert.equal(versionTitle({ version_number: 2, minor_number: 1, label: 'Post-ban' }), 'v2.1 · Post-ban');
    assert.equal(versionTitle({ version_number: 2, minor_number: 0, label: '' }), 'v2');
  });

  it('starts at v1 whatever kind is chosen', () => {
    assert.deepEqual(nextVersionNumber([], 'minor'), { version_number: 1, minor_number: 0 });
    assert.deepEqual(nextVersionNumber([], 'major'), { version_number: 1, minor_number: 0 });
  });

  it('increments from the highest existing version', () => {
    const existing = [
      { version_number: 1, minor_number: 0 },
      { version_number: 2, minor_number: 1 },
      { version_number: 2, minor_number: 0 },
    ];
    assert.deepEqual(nextVersionNumber(existing, 'minor'), { version_number: 2, minor_number: 2 });
    assert.deepEqual(nextVersionNumber(existing, 'major'), { version_number: 3, minor_number: 0 });
  });

  it('sorts highest first', () => {
    const sorted = [
      { version_number: 1, minor_number: 2 },
      { version_number: 2, minor_number: 0 },
      { version_number: 1, minor_number: 10 },
    ].sort(compareVersionsDesc);
    assert.deepEqual(sorted.map(versionName), ['v2', 'v1.10', 'v1.2']);
  });
});
