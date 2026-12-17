import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { APP_VERSION, RELEASES, compareVersions, formatReleaseDate, latestRelease, searchReleases } from '../lib/changelog';

test('the newest release is the app version in app.json and package.json', () => {
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')) as { expo: { version: string } };
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  assert.equal(latestRelease().version, APP_VERSION);
  assert.equal(app.expo.version, APP_VERSION);
  assert.equal(pkg.version, APP_VERSION);
});

test('releases are newest first, dated, and say something', () => {
  for (let i = 0; i < RELEASES.length; i += 1) {
    const r = RELEASES[i];
    assert.match(r.version, /^\d+\.\d+\.\d+$/, r.version);
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/, r.version);
    assert.ok(r.title.trim() !== '' && r.notes.length > 0, r.version);
    if (i > 0) {
      assert.ok(compareVersions(RELEASES[i - 1].version, r.version) > 0, `${RELEASES[i - 1].version} should be newer than ${r.version}`);
      assert.ok(RELEASES[i - 1].date >= r.date, `${RELEASES[i - 1].version} is dated before ${r.version}`);
    }
  }
});

test('formatReleaseDate and compareVersions', () => {
  assert.equal(formatReleaseDate('2026-12-14'), '14 Dec 2026');
  assert.equal(formatReleaseDate('2026-01-05'), '5 Jan 2026');
  assert.equal(formatReleaseDate('soon'), 'soon');
  assert.ok(compareVersions('1.10.0', '1.9.3') > 0);
  assert.ok(compareVersions('1.2', '1.2.0') === 0);
  assert.ok(compareVersions('0.9.9', '1.0.0') < 0);
});

test('searchReleases matches every word against version, title, date and notes, case ignored', () => {
  const releases = [
    { version: '1.2.0', date: '2026-12-01', title: 'Sideboard guide', notes: ['Plans per opponent deck.'] },
    { version: '1.1.0', date: '2026-11-20', title: 'Events', notes: ['Matches group into events.'] },
  ];
  assert.deepEqual(searchReleases(releases, '').map((r) => r.version), ['1.2.0', '1.1.0']);
  assert.deepEqual(searchReleases(releases, 'SIDEBOARD').map((r) => r.version), ['1.2.0']);
  assert.deepEqual(searchReleases(releases, 'opponent plans').map((r) => r.version), ['1.2.0']);
  assert.deepEqual(searchReleases(releases, '1.1').map((r) => r.version), ['1.1.0']);
  assert.deepEqual(searchReleases(releases, 'nov 2026').map((r) => r.version), ['1.1.0']);
  assert.deepEqual(searchReleases(releases, 'nothing here'), []);
});
