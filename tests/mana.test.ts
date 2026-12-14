import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { identityColors, identityName, normalizeIdentity } from '../lib/mana.ts';
import { parseCard } from '../lib/scryfall.ts';

describe('normalizeIdentity', () => {
  it('orders, de-duplicates and drops unknown letters', () => {
    assert.equal(normalizeIdentity('rw'), 'WR');
    assert.equal(normalizeIdentity('GWG x'), 'WG');
    assert.equal(normalizeIdentity(''), '');
    assert.equal(normalizeIdentity('C'), 'C');
    assert.equal(normalizeIdentity('CR'), 'R');
  });
  it('names guilds, shards and wedges', () => {
    assert.equal(identityName('WR'), 'Boros');
    assert.equal(identityName('RW'), 'Boros');
    assert.equal(identityName('UBR'), 'Grixis');
    assert.equal(identityName('WUBRG'), 'Five-colour');
    assert.equal(identityName('WUBR'), 'White-Blue-Black-Red');
    assert.equal(identityName('C'), 'Colourless');
    assert.equal(identityName(''), '');
    assert.deepEqual(identityColors('rg'), ['R', 'G']);
  });
});

describe('parseCard', () => {
  it('reads a single-faced card', () => {
    const c = parseCard({ name: 'Lightning Bolt', image_uris: { art_crop: 'https://img/bolt.jpg' }, color_identity: ['R'] });
    assert.deepEqual(c, { name: 'Lightning Bolt', artCrop: 'https://img/bolt.jpg', colorIdentity: 'R' });
  });
  it('takes the front face of a double-faced card', () => {
    const c = parseCard({ name: 'Fable // Reflection', card_faces: [{ image_uris: { art_crop: 'https://img/front.jpg' } }], color_identity: ['R'] });
    assert.equal(c?.artCrop, 'https://img/front.jpg');
  });
  it('rejects junk', () => {
    assert.equal(parseCard(null), null);
    assert.equal(parseCard({ object: 'error' }), null);
  });
});
