import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clampPage, pageCount, pageLabel, pageSlice } from '../lib/paging.ts';

const items = Array.from({ length: 23 }, (_, i) => i + 1);

describe('paging', () => {
  it('counts pages, never fewer than one', () => {
    assert.equal(pageCount(0, 10), 1);
    assert.equal(pageCount(10, 10), 1);
    assert.equal(pageCount(11, 10), 2);
    assert.equal(pageCount(23, 10), 3);
  });
  it('slices the requested page and clamps out-of-range pages', () => {
    assert.deepEqual(pageSlice(items, 0, 10), items.slice(0, 10));
    assert.deepEqual(pageSlice(items, 2, 10), [21, 22, 23]);
    assert.deepEqual(pageSlice(items, 9, 10), [21, 22, 23]);
    assert.deepEqual(pageSlice(items, -1, 10), items.slice(0, 10));
    assert.equal(clampPage(5, 23, 10), 2);
  });
  it('labels the visible range', () => {
    assert.equal(pageLabel(0, 23, 10), '1–10 of 23');
    assert.equal(pageLabel(2, 23, 10), '21–23 of 23');
    assert.equal(pageLabel(0, 0, 10), '0 of 0');
    assert.equal(pageLabel(0, 1, 10), '1–1 of 1');
  });
});
