import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cardKeys, fromRow, isStale, matchCollection, parseScryfallCard, toRow } from '../lib/cardData.ts';

const bolt = {
  name: 'Lightning Bolt',
  type_line: 'Instant',
  mana_cost: '{R}',
  cmc: 1,
  colors: ['R'],
  color_identity: ['R'],
  keywords: [],
  oracle_text: 'Lightning Bolt deals 3 damage to any target.',
  legalities: { modern: 'legal', standard: 'not_legal' },
  prices: { usd: '1.50' },
  image_uris: { small: 'https://img/bolt-small.jpg', normal: 'https://img/bolt.jpg' },
};
const dfc = {
  name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki',
  type_line: 'Enchantment — Saga // Enchantment Creature — Goblin Shaman',
  cmc: 3,
  color_identity: ['R'],
  keywords: ['Transform'],
  legalities: { modern: 'legal' },
  prices: { usd: null },
  card_faces: [
    { name: 'Fable of the Mirror-Breaker', mana_cost: '{2}{R}', colors: ['R'], oracle_text: 'Saga text', image_uris: { small: 'https://img/fable-small.jpg', normal: 'https://img/fable.jpg' } },
    { name: 'Reflection of Kiki-Jiki', mana_cost: '', colors: ['R'], oracle_text: 'Back text', image_uris: { small: 'https://img/back.jpg' } },
  ],
};

describe('card data', () => {
  it('parses a Scryfall card, taking faces into account', () => {
    const b = parseScryfallCard(bolt, 'lightning bolt', '2026-12-17T00:00:00Z')!;
    assert.equal(b.name, 'Lightning Bolt');
    assert.equal(b.mana_value, 1);
    assert.equal(b.colors, 'R');
    assert.equal(b.legalities.modern, 'legal');
    assert.equal(b.price_usd, '1.50');
    assert.equal(b.image_small, 'https://img/bolt-small.jpg');
    const f = parseScryfallCard(dfc, 'fable of the mirror-breaker', '2026-12-17T00:00:00Z')!;
    assert.equal(f.mana_cost, '{2}{R}');
    assert.equal(f.colors, 'R');
    assert.equal(f.oracle_text, 'Saga text\n//\nBack text');
    assert.equal(f.image_small, 'https://img/fable-small.jpg');
    assert.equal(f.price_usd, '');
    assert.equal(parseScryfallCard({}, 'x', 'now'), null);
  });

  it('answers to face names and the front half of a split name', () => {
    assert.deepEqual(cardKeys({ name: 'Wear // Tear' }), ['wear // tear', 'wear']);
    assert.ok(cardKeys(dfc).includes('reflection of kiki-jiki'));
  });

  it('matches found cards back to the requested names', () => {
    const rows = matchCollection(['Fable of the Mirror-Breaker', 'lightning bolt', 'Nope'], [bolt, dfc], 'now');
    assert.deepEqual(
      rows.map((r) => [r.name_key, r.name]),
      [
        ['fable of the mirror-breaker', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'],
        ['lightning bolt', 'Lightning Bolt'],
      ]
    );
  });

  it('round-trips through a stored row and knows when a row is stale', () => {
    const b = parseScryfallCard(bolt, 'lightning bolt', '2026-12-01T00:00:00Z')!;
    assert.deepEqual(fromRow(toRow(b)), b);
    assert.equal(isStale(b.fetched_at, new Date('2026-12-17T00:00:00Z')), true);
    assert.equal(isStale(b.fetched_at, new Date('2026-12-03T00:00:00Z')), false);
    assert.equal(isStale('garbage', new Date()), true);
  });
});
