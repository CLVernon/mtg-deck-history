import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { accentFor, accentForIdentity, accentForName, accentIndex, initialsFor, shade, withAlpha } from '../lib/accent';
import { MANA_DEEP, MANA_HEX } from '../lib/mana';

const HEX = /^#[0-9a-f]{6}$/;

describe('accentForName', () => {
  it('gives the same accent for the same name, ignoring case and surrounding spaces', () => {
    assert.deepEqual(accentForName('Boros Energy', 'light'), accentForName('  boros energy ', 'light'));
    assert.equal(accentIndex('Amulet Titan'), accentIndex('AMULET TITAN  '));
  });

  it('spreads different names over the palette', () => {
    const names = ['Boros Energy', 'Amulet Titan', 'Tron', 'Burn', 'Jeskai Control', 'Living End', 'Affinity', 'Yawgmoth', 'Scam', 'Murktide'];
    const indexes = new Set(names.map(accentIndex));
    assert.ok(indexes.size > 1, 'not every name lands on one colour');
    for (const i of indexes) assert.ok(i >= 0 && i < 8);
  });

  it('is stable across runs so devices agree (FNV-1a reference values)', () => {
    assert.equal(accentIndex(''), 0x811c9dc5 % 8);
    const fnvA = Math.imul(0x811c9dc5 ^ 'a'.charCodeAt(0), 0x01000193) >>> 0;
    assert.equal(accentIndex('a'), fnvA % 8);
    assert.equal(accentIndex('Boros Energy'), accentIndex('Boros Energy'));
  });

  it('has vivid stops, deep stops behind white text and a soft surface, in both schemes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const a = accentForName('Boros Energy', scheme);
      assert.ok(a.stops.length >= 2);
      assert.ok(a.deep.length >= 2);
      assert.equal(a.from, a.stops[0]);
      for (const c of [...a.stops, ...a.deep, a.soft, a.onSoft]) assert.match(c, HEX);
    }
    assert.notDeepEqual(accentForName('Boros Energy', 'light'), accentForName('Boros Energy', 'dark'));
  });
});

describe('accentForIdentity', () => {
  it('is null without a colour identity', () => {
    assert.equal(accentForIdentity('', 'light'), null);
    assert.equal(accentForIdentity('xyz', 'light'), null);
  });

  it('uses the mana colours as stops in WUBRG order with the deep stops behind text', () => {
    const a = accentForIdentity('rw', 'light')!;
    assert.deepEqual(a.stops, [MANA_HEX.W, MANA_HEX.R]);
    assert.deepEqual(a.deep, [MANA_DEEP.W, MANA_DEEP.R]);
    assert.equal(a.from, MANA_HEX.W);
    assert.match(a.soft, HEX);
    assert.match(a.onSoft, HEX);
  });

  it('gives a mono-colour deck two stops, the second darker', () => {
    const a = accentForIdentity('R', 'dark')!;
    assert.deepEqual(a.stops, [MANA_HEX.R, MANA_DEEP.R]);
    assert.equal(a.deep[0], MANA_DEEP.R);
    assert.equal(a.deep[1], shade(MANA_DEEP.R, -0.25));
    assert.equal(a.deep.length, 2);
  });

  it('handles colourless and five colours', () => {
    assert.deepEqual(accentForIdentity('C', 'light')!.stops, [MANA_HEX.C, MANA_DEEP.C]);
    assert.equal(accentForIdentity('WUBRG', 'light')!.stops.length, 5);
  });
});

describe('accentFor', () => {
  it('prefers the colour identity over the name', () => {
    assert.deepEqual(accentFor({ name: 'Boros Energy', colors: 'RW' }, 'light'), accentForIdentity('RW', 'light'));
  });

  it('falls back to the name when colours are missing or empty', () => {
    assert.deepEqual(accentFor({ name: 'Boros Energy', colors: '' }, 'light'), accentForName('Boros Energy', 'light'));
    assert.deepEqual(accentFor({ name: 'Boros Energy' }, 'dark'), accentForName('Boros Energy', 'dark'));
  });
});

describe('colour helpers', () => {
  it('shade darkens with a negative amount and lightens with a positive one', () => {
    assert.equal(shade('#808080', -0.5), '#404040');
    assert.equal(shade('#000000', 1), '#ffffff');
    assert.equal(shade('#ffffff', -1), '#000000');
    assert.equal(shade('#123456', 0), '#123456');
  });

  it('withAlpha turns a hex colour into rgba', () => {
    assert.equal(withAlpha('#ff0080', 0.5), 'rgba(255, 0, 128, 0.5)');
  });

  it('initialsFor takes up to two letters from the name', () => {
    assert.equal(initialsFor('Boros Energy'), 'BE');
    assert.equal(initialsFor('tron'), 'TR');
    assert.equal(initialsFor('  Amulet   Titan  '), 'AT');
    assert.equal(initialsFor('X'), 'X');
    assert.equal(initialsFor('   '), '?');
  });
});
