import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { autocompleteCards, COLLECTION_CHUNK, fetchCard, fetchCollection, lookupCard, parseCard } from '../lib/scryfall';

type Call = { url: string; init: RequestInit | undefined };
let calls: Call[] = [];
let answer: (call: Call) => Response | Promise<Response> = () => json({});
const realFetch = globalThis.fetch;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  calls = [];
  answer = () => json({});
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init };
    calls.push(call);
    return answer(call);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const bolt = { name: 'Lightning Bolt', image_uris: { art_crop: 'https://cards.scryfall.io/art/bolt.jpg' }, color_identity: ['R'] };
const dfc = {
  name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki',
  card_faces: [{ image_uris: { art_crop: 'https://cards.scryfall.io/art/fable.jpg' } }, { image_uris: { art_crop: 'https://cards.scryfall.io/art/kiki.jpg' } }],
  color_identity: ['R'],
};

describe('parseCard', () => {
  it('takes the name, art crop and colour identity', () => {
    assert.deepEqual(parseCard(bolt), { name: 'Lightning Bolt', artCrop: 'https://cards.scryfall.io/art/bolt.jpg', colorIdentity: 'R' });
  });

  it('uses the front face\'s art for a double-faced card', () => {
    assert.equal(parseCard(dfc)!.artCrop, 'https://cards.scryfall.io/art/fable.jpg');
  });

  it('copes with missing art and identity', () => {
    assert.deepEqual(parseCard({ name: 'Plain' }), { name: 'Plain', artCrop: '', colorIdentity: '' });
    assert.equal(parseCard({ name: 'X', image_uris: { art_crop: 7 } })!.artCrop, '');
    assert.equal(parseCard({ name: 'X', color_identity: ['W', 3, 'U'] })!.colorIdentity, 'WU');
  });

  it('rejects anything without a name', () => {
    assert.equal(parseCard(null), null);
    assert.equal(parseCard('bolt'), null);
    assert.equal(parseCard({}), null);
    assert.equal(parseCard({ name: '' }), null);
  });
});

describe('autocompleteCards', () => {
  it('does not ask for fewer than two characters', async () => {
    assert.deepEqual(await autocompleteCards(' l '), []);
    assert.deepEqual(await autocompleteCards(''), []);
    assert.equal(calls.length, 0);
  });

  it('asks the autocomplete endpoint with the trimmed, encoded query and returns the names', async () => {
    answer = () => json({ data: ['Lightning Bolt', 'Lightning Helix', 42, null] });
    const names = await autocompleteCards('  lightning b ');
    assert.deepEqual(names, ['Lightning Bolt', 'Lightning Helix']);
    assert.equal(calls[0].url, 'https://api.scryfall.com/cards/autocomplete?q=lightning%20b');
    assert.equal((calls[0].init?.headers as Record<string, string>).Accept, 'application/json');
  });

  it('passes the abort signal through', async () => {
    const controller = new AbortController();
    answer = () => json({ data: [] });
    await autocompleteCards('bolt', controller.signal);
    assert.equal(calls[0].init?.signal, controller.signal);
  });

  it('fails soft: an error status, odd JSON or an unreachable server give no suggestions', async () => {
    answer = () => json({ data: [] }, 500);
    assert.deepEqual(await autocompleteCards('bolt'), []);
    answer = () => json({ data: 'not a list' });
    assert.deepEqual(await autocompleteCards('bolt'), []);
    answer = () => new Response('<html>', { status: 200 });
    assert.deepEqual(await autocompleteCards('bolt'), []);
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    assert.deepEqual(await autocompleteCards('bolt'), []);
  });
});

describe('fetchCard', () => {
  it('returns null for a blank name without asking', async () => {
    assert.equal(await fetchCard('   '), null);
    assert.equal(calls.length, 0);
  });

  it('looks a card up by fuzzy name and returns its art and colours', async () => {
    answer = () => json(bolt);
    const info = await fetchCard(' lightning bolt ');
    assert.deepEqual(info, { name: 'Lightning Bolt', artCrop: 'https://cards.scryfall.io/art/bolt.jpg', colorIdentity: 'R' });
    assert.equal(calls[0].url, 'https://api.scryfall.com/cards/named?fuzzy=lightning%20bolt');
  });

  it('answers null for an unknown card (404) but throws when the server fails, so misses can be remembered', async () => {
    answer = () => json({ object: 'error' }, 404);
    assert.equal(await fetchCard('nope'), null);
    answer = () => json({ object: 'error' }, 503);
    await assert.rejects(() => fetchCard('bolt'), /503/);
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(() => fetchCard('bolt'), TypeError);
  });

  it('lookupCard is the soft version: null on any failure', async () => {
    answer = () => json({ object: 'error' }, 503);
    assert.equal(await lookupCard('bolt'), null);
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    assert.equal(await lookupCard('bolt'), null);
    answer = () => json(dfc);
    assert.equal((await lookupCard('fable'))!.artCrop, 'https://cards.scryfall.io/art/fable.jpg');
    assert.equal(await lookupCard(''), null);
  });
});

describe('fetchCollection', () => {
  it('POSTs the trimmed, non-blank names as identifiers and returns the card objects', async () => {
    answer = () => json({ data: [bolt, dfc], not_found: [] });
    const found = await fetchCollection([' Lightning Bolt ', '', '   ', 'Fable of the Mirror-Breaker']);
    assert.equal(found.length, 2);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.scryfall.com/cards/collection');
    assert.equal(calls[0].init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { identifiers: [{ name: 'Lightning Bolt' }, { name: 'Fable of the Mirror-Breaker' }] });
    assert.equal((calls[0].init?.headers as Record<string, string>)['Content-Type'], 'application/json');
  });

  it('never names more than 75 cards in one request', async () => {
    answer = () => json({ data: [] });
    await fetchCollection(Array.from({ length: 100 }, (_, i) => `Card ${i}`));
    assert.equal(JSON.parse(String(calls[0].init?.body)).identifiers.length, COLLECTION_CHUNK);
  });

  it('makes no request when every name is blank', async () => {
    assert.deepEqual(await fetchCollection(['', '  ']), []);
    assert.equal(calls.length, 0);
  });

  it('throws on an error status or when unreachable, and gives an empty list for odd JSON', async () => {
    answer = () => json({ error: 'rate limited' }, 429);
    await assert.rejects(() => fetchCollection(['Bolt']), /429/);
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(() => fetchCollection(['Bolt']), TypeError);
    answer = () => json({ data: 'oops' });
    assert.deepEqual(await fetchCollection(['Bolt']), []);
  });

  it('passes the abort signal through', async () => {
    const controller = new AbortController();
    answer = () => json({ data: [] });
    await fetchCollection(['Bolt'], controller.signal);
    assert.equal(calls[0].init?.signal, controller.signal);
  });
});
