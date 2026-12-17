import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cardKeys, collectCardKeys, fromRow, isStale, keysToFetch, lastAnnouncement, matchCollection, parseScryfallCard, toRow } from '../lib/cardData.ts';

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
  image_uris: { small: 'https://img/bolt-small.jpg', normal: 'https://img/bolt.jpg' },
};
const dfc = {
  name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki',
  type_line: 'Enchantment — Saga // Enchantment Creature — Goblin Shaman',
  cmc: 3,
  color_identity: ['R'],
  keywords: ['Transform'],
  legalities: { modern: 'legal' },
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
    assert.equal(b.image_small, 'https://img/bolt-small.jpg');
    const f = parseScryfallCard(dfc, 'fable of the mirror-breaker', '2026-12-17T00:00:00Z')!;
    assert.equal(f.mana_cost, '{2}{R}');
    assert.equal(f.colors, 'R');
    assert.equal(f.oracle_text, 'Saga text\n//\nBack text');
    assert.equal(f.image_small, 'https://img/fable-small.jpg');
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

  it('round-trips through a stored row', () => {
    const b = parseScryfallCard(bolt, 'lightning bolt', '2026-12-01T00:00:00Z')!;
    assert.deepEqual(fromRow(toRow(b)), b);
  });

  it('finds the last Monday 18:00 UK time, in winter and in summer', () => {
    assert.equal(lastAnnouncement(new Date('2026-12-16T12:00:00Z')).toISOString(), '2026-12-14T18:00:00.000Z');
    assert.equal(lastAnnouncement(new Date('2026-12-14T17:59:00Z')).toISOString(), '2026-12-07T18:00:00.000Z');
    assert.equal(lastAnnouncement(new Date('2026-12-14T18:00:00Z')).toISOString(), '2026-12-14T18:00:00.000Z');
    assert.equal(lastAnnouncement(new Date('2026-12-20T23:59:00Z')).toISOString(), '2026-12-14T18:00:00.000Z');
    // British Summer Time: 18:00 in London is 17:00 UTC.
    assert.equal(lastAnnouncement(new Date('2026-07-08T12:00:00Z')).toISOString(), '2026-07-06T17:00:00.000Z');
    // The Wednesday after the clocks go back (25 October 2026): the previous Monday was still summer time.
    assert.equal(lastAnnouncement(new Date('2026-10-21T12:00:00Z')).toISOString(), '2026-10-19T17:00:00.000Z');
    assert.equal(lastAnnouncement(new Date('2026-10-28T12:00:00Z')).toISOString(), '2026-10-26T18:00:00.000Z');
  });

  it('marks a row stale after each announcement, and once more the day after a fetch made just after one', () => {
    const now = new Date('2026-12-16T12:00:00Z'); // Wednesday
    assert.equal(isStale('2026-12-10T12:00:00Z', now), true); // before Monday's announcement
    assert.equal(isStale('2026-12-15T19:00:00Z', now), false); // fetched more than a day after it
    assert.equal(isStale('2026-12-14T19:00:00Z', now), true); // fetched in the hour after it: Scryfall may not have caught up
    assert.equal(isStale('2026-12-14T19:00:00Z', new Date('2026-12-14T20:00:00Z')), false); // but not asked again the same evening
    assert.equal(isStale('garbage', now), true);
  });
});

describe('cache warming helpers', () => {
  it('collects every distinct name across deck lists', () => {
    assert.deepEqual(collectCardKeys(['4 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Wear // Tear', '4 lightning bolt\n1 Ragavan, Nimble Pilferer', '']), [
      'lightning bolt',
      'mountain',
      'wear // tear',
      'ragavan, nimble pilferer',
    ]);
  });

  it('asks only for keys that are missing or stale', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    const fresh = parseScryfallCard(bolt, 'lightning bolt', '2026-12-15T19:00:00Z')!;
    const stale = parseScryfallCard({ ...bolt, name: 'Mountain' }, 'mountain', '2026-12-01T00:00:00Z')!;
    const cached = new Map([
      [fresh.name_key, fresh],
      [stale.name_key, stale],
    ]);
    assert.deepEqual(keysToFetch(['lightning bolt', 'mountain', 'ragavan'], cached, now), ['mountain', 'ragavan']);
  });
});
