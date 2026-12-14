import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decksMissingArt, fillMissingArt } from '../lib/keyCardArt';

const decks = [
  { id: 1, key_card: 'Karn Liberated', key_card_image: '' },
  { id: 2, key_card: 'Thoughtseize', key_card_image: 'https://img/thoughtseize.jpg' },
  { id: 3, key_card: '', key_card_image: '' },
  { id: 4, key_card: 'Not A Card', key_card_image: '' },
];

test('decksMissingArt picks decks with a key card and no art', () => {
  assert.deepEqual(
    decksMissingArt(decks).map((d) => d.id),
    [1, 4]
  );
});

test('fillMissingArt saves found art, remembers misses and fails soft', async () => {
  const looked: string[] = [];
  const saved: [number, string][] = [];
  const lookup = async (name: string) => {
    looked.push(name);
    if (name === 'Karn Liberated') return { artCrop: 'https://img/karn.jpg' };
    if (name === 'Not A Card') return null;
    throw new Error('offline');
  };
  const save = async (id: number, image: string) => {
    saved.push([id, image]);
  };
  const skip = new Set<string>();

  assert.equal(await fillMissingArt(decks, lookup, save, skip), 1);
  assert.deepEqual(looked, ['Karn Liberated', 'Not A Card']);
  assert.deepEqual(saved, [[1, 'https://img/karn.jpg']]);
  assert.deepEqual([...skip], ['not a card']);

  // A second pass asks about nothing already answered or missed.
  looked.length = 0;
  const again = decks.map((d) => (d.id === 1 ? { ...d, key_card_image: 'https://img/karn.jpg' } : d));
  assert.equal(await fillMissingArt(again, lookup, save, skip), 0);
  assert.deepEqual(looked, []);

  // A lookup that throws is a miss for this pass but is retried later.
  const flaky = [{ id: 5, key_card: 'Sol Ring', key_card_image: '' }];
  assert.equal(await fillMissingArt(flaky, lookup, save, skip), 0);
  assert.equal(skip.has('sol ring'), false);
});
