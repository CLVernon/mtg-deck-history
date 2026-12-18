import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newUid, nowIso } from '../lib/uid';

describe('newUid', () => {
  it('is 32 lower-case hex characters', () => {
    for (let i = 0; i < 50; i++) assert.match(newUid(), /^[0-9a-f]{32}$/);
  });

  it('does not repeat', () => {
    const ids = new Set(Array.from({ length: 2000 }, newUid));
    assert.equal(ids.size, 2000);
  });

  it('uses every hex digit over many draws', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) for (const ch of newUid()) seen.add(ch);
    assert.equal(seen.size, 16);
  });
});

describe('nowIso', () => {
  it('is an ISO 8601 UTC timestamp with milliseconds, close to now', () => {
    const before = Date.now();
    const iso = nowIso();
    assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const t = Date.parse(iso);
    assert.ok(t >= before && t <= Date.now());
  });

  it('sorts lexically in time order, which updated_at comparisons rely on', async () => {
    const a = nowIso();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const b = nowIso();
    assert.ok(b > a);
  });
});
