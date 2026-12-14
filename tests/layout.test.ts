import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { accentFor, accentForIdentity, accentIndex, initialsFor, shade, withAlpha } from '../lib/accent.ts';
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
    assert.deepEqual(accentFor({ name: 'Amulet Titan' }, 'light'), accentFor({ name: 'amulet titan' }, 'light'));
  });
  it('spreads different names across the palette', () => {
    const names = ['Amulet Titan', 'Boros Energy', 'Dimir Murktide', 'Jeskai Control', 'Yawgmoth', 'Tron', 'Burn', 'Affinity'];
    assert.ok(new Set(names.map(accentIndex)).size >= 3);
  });
  it('prefers the colour identity when set', () => {
    const boros = accentFor({ name: 'Boros Energy', colors: 'WR' }, 'light');
    assert.equal(boros.stops.length, 2);
    assert.equal(boros.from, '#e9d9a6');
    assert.equal(accentForIdentity('', 'light'), null);
    assert.equal(accentForIdentity('R', 'dark')?.stops.length, 2);
    assert.equal(accentForIdentity('WUBRG', 'light')?.deep.length, 5);
  });
  it('shades and adds alpha', () => {
    assert.equal(shade('#808080', -0.5), '#404040');
    assert.equal(shade('#000000', 0.5), '#808080');
    assert.equal(withAlpha('#ff0000', 0.5), 'rgba(255, 0, 0, 0.5)');
  });
  it('builds initials', () => {
    assert.equal(initialsFor('Amulet Titan'), 'AT');
    assert.equal(initialsFor('Burn'), 'BU');
    assert.equal(initialsFor('   '), '?');
  });
});
