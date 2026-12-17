import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CardData } from '../lib/cardData.ts';
import { averageManaValue, groupByType, legality, lookupIn, manaCurve, scryfallFormat, totalPrice, typeGroup } from '../lib/deckStats.ts';

const card = (name: string, type_line: string, mana_value: number, over: Partial<CardData> = {}): CardData => ({
  name_key: name.toLowerCase(),
  name,
  type_line,
  mana_cost: '',
  mana_value,
  colors: '',
  color_identity: '',
  keywords: [],
  oracle_text: '',
  legalities: { modern: 'legal' },
  price_usd: '',
  image_small: '',
  image_normal: '',
  fetched_at: 'now',
  ...over,
});
const data = new Map(
  [
    card('Ragavan', 'Legendary Creature — Monkey Pirate', 1, { legalities: { modern: 'banned' }, price_usd: '40' }),
    card('Lightning Bolt', 'Instant', 1, { price_usd: '1.50' }),
    card('Blood Moon', 'Enchantment', 3),
    card('Mountain', 'Basic Land — Mountain', 0, { price_usd: '0.10' }),
    card('Fable', 'Enchantment — Saga // Enchantment Creature — Goblin', 3),
    card('Golem', 'Artifact Creature — Golem', 9),
  ].map((c) => [c.name_key, c])
);
const lookup = lookupIn(data);
const main = [
  { quantity: 4, name: 'Ragavan' },
  { quantity: 4, name: 'Lightning Bolt' },
  { quantity: 2, name: 'Blood Moon' },
  { quantity: 20, name: 'Mountain' },
  { quantity: 1, name: 'Golem' },
  { quantity: 3, name: 'Mystery Card' },
];

describe('deck stats', () => {
  it('files cards by their front face type', () => {
    assert.equal(typeGroup('Artifact Creature — Golem'), 'Creature');
    assert.equal(typeGroup('Legendary Artifact'), 'Artifact');
    assert.equal(typeGroup('Enchantment — Saga // Enchantment Creature — Goblin'), 'Enchantment');
    assert.equal(typeGroup('Basic Land — Mountain'), 'Land');
    assert.equal(typeGroup('Kindred Instant — Elf'), 'Instant');
    assert.equal(typeGroup('Dungeon'), 'Other');
  });

  it('groups a list by type with counts, unknown cards last', () => {
    assert.deepEqual(
      groupByType(main, lookup).map((s) => [s.group, s.count]),
      [
        ['Creature', 5],
        ['Instant', 4],
        ['Enchantment', 2],
        ['Land', 20],
        ['Unknown', 3],
      ]
    );
  });

  it('builds the mana curve from nonland cards with data', () => {
    assert.deepEqual(
      manaCurve(main, lookup).map((b) => b.count),
      [0, 8, 0, 2, 0, 0, 0, 1]
    );
    assert.equal(averageManaValue(main, lookup)?.toFixed(2), '2.09');
    assert.equal(averageManaValue([{ quantity: 1, name: 'Mountain' }], lookup), null);
  });

  it('reports legality problems once per card and counts unchecked cards', () => {
    const l = legality(main, lookup, 'Modern');
    assert.equal(l.format, 'modern');
    assert.deepEqual(l.problems, [{ name: 'Ragavan', status: 'banned' }]);
    assert.equal(l.unknown, 1);
    assert.equal(legality(main, lookup, 'Limited').format, null);
    assert.equal(scryfallFormat('EDH'), 'commander');
    assert.equal(scryfallFormat('My cube'), null);
  });

  it('adds up prices and counts unpriced cards', () => {
    assert.deepEqual(totalPrice(main, lookup), { usd: 4 * 40 + 4 * 1.5 + 20 * 0.1, unpriced: 2 + 1 + 3 });
  });
});
