import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { accentFor, accentIndex, initialsFor } from '../lib/accent.ts';
import { breakpointFor, columnsFor } from '../lib/layout.ts';

describe('breakpointFor', () => {
  it('classifies phone, tablet and desktop widths', () => {
    assert.equal(breakpointFor(390).size, 'compact');
    assert.equal(breakpointFor(699).size, 'compact');
    assert.equal(breakpointFor(700).size, 'medium');
    assert.equal(breakpointFor(1023).size, 'medium');
    assert.equal(breakpointFor(1024).size, 'wide');
    assert.equal(breakpointFor(1440).wide, true);
  });
});

describe('columnsFor', () => {
  it('fits as many columns of the minimum width as the gap allows', () => {
    assert.equal(columnsFor(0, 280, 12), 1);
    assert.equal(columnsFor(358, 280, 12), 1);
    assert.equal(columnsFor(572, 280, 12), 2);
    assert.equal(columnsFor(1040, 280, 12), 3);
  });
});

describe('accents', () => {
  it('is stable and ignores case and padding', () => {
    assert.equal(accentIndex('Amulet Titan'), accentIndex('  amulet titan '));
    assert.deepEqual(accentFor('Amulet Titan', 'light'), accentFor('amulet titan', 'light'));
  });
  it('spreads different names across the palette', () => {
    const names = ['Amulet Titan', 'Boros Energy', 'Dimir Murktide', 'Jeskai Control', 'Yawgmoth', 'Tron', 'Burn', 'Affinity'];
    assert.ok(new Set(names.map(accentIndex)).size >= 3);
  });
  it('builds initials', () => {
    assert.equal(initialsFor('Amulet Titan'), 'AT');
    assert.equal(initialsFor('Burn'), 'BU');
    assert.equal(initialsFor('   '), '?');
  });
});
