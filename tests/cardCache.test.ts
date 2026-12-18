import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import { fetchCards, warmCardCache } from '../lib/cardCache';
import type { CardData } from '../lib/cardData';
import { createDeck, getCachedCards, putCachedCards } from '../lib/repo';
import { COLLECTION_CHUNK } from '../lib/scryfall';
import { openMigratedDatabase } from './sqlite';

/**
 * lib/cardCache.ts remembers names Scryfall did not know for the whole
 * process, so every test here uses card names of its own.
 */

type Call = { url: string; method: string; identifiers: string[] };
let calls: Call[] = [];
let answer: (call: Call) => Response | Promise<Response> = () => json({ data: [], not_found: [] });
const realFetch = globalThis.fetch;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const scryfallCard = (name: string) => ({
  name,
  type_line: 'Instant',
  mana_cost: '{R}',
  cmc: 1,
  colors: ['R'],
  color_identity: ['R'],
  keywords: [],
  oracle_text: '',
  legalities: { modern: 'legal' },
  image_uris: { small: `https://img/${name}-small.jpg`, normal: `https://img/${name}.jpg` },
});
/** Answers a collection request with every requested name it is told to know. */
const knowing = (known: (name: string) => boolean) => (call: Call) => json({ data: call.identifiers.filter(known).map(scryfallCard), not_found: [] });

beforeEach(() => {
  calls = [];
  answer = () => json({ data: [], not_found: [] });
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as { identifiers: { name: string }[] }) : { identifiers: [] };
    const call = { url: String(url), method: init?.method ?? 'GET', identifiers: body.identifiers.map((i) => i.name) };
    calls.push(call);
    return answer(call);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function open(): Promise<SQLiteDatabase> {
  return (await openMigratedDatabase()) as unknown as SQLiteDatabase;
}

describe('fetchCards', () => {
  it('asks Scryfall\'s collection endpoint for the keys in chunks of 75 and stores what it finds', async () => {
    const db = await open();
    const keys = Array.from({ length: COLLECTION_CHUNK + 5 }, (_, i) => `chunked card ${i}`);
    answer = knowing(() => true);
    const batches: number[] = [];
    await fetchCards(db, keys, { onFound: (cards: CardData[]) => batches.push(cards.length) });
    assert.equal(calls.length, 2);
    assert.ok(calls.every((c) => c.url === 'https://api.scryfall.com/cards/collection' && c.method === 'POST'));
    assert.equal(calls[0].identifiers.length, COLLECTION_CHUNK);
    assert.deepEqual(calls[1].identifiers, keys.slice(COLLECTION_CHUNK));
    assert.deepEqual(batches, [COLLECTION_CHUNK, 5]);
    const cached = await getCachedCards(db, keys);
    assert.equal(cached.length, keys.length);
    assert.equal(cached.find((c) => c.name_key === 'chunked card 3')!.image_small, 'https://img/chunked card 3-small.jpg');
    assert.ok(cached.every((c) => Date.parse(c.fetched_at) > 0));
  });

  it('makes no request for an empty list', async () => {
    const db = await open();
    await fetchCards(db, []);
    assert.equal(calls.length, 0);
  });

  it('remembers names Scryfall did not know and does not ask for them again', async () => {
    const db = await open();
    answer = knowing((n) => n === 'remembered known');
    await fetchCards(db, ['remembered known', 'remembered unknown']);
    assert.equal(calls.length, 1);
    assert.equal((await getCachedCards(db, ['remembered known', 'remembered unknown'])).length, 1);
    await fetchCards(db, ['remembered unknown']);
    assert.equal(calls.length, 1, 'the unknown name is not asked for twice');
    await fetchCards(db, ['remembered known', 'remembered unknown', 'remembered new']);
    assert.deepEqual(calls[1].identifiers, ['remembered known', 'remembered new']);
  });

  it('does not call onFound when a chunk found nothing', async () => {
    const db = await open();
    let called = 0;
    await fetchCards(db, ['nothing found here'], { onFound: () => (called += 1) });
    assert.equal(calls.length, 1);
    assert.equal(called, 0);
  });

  it('stops quietly at a request that gets no answer and keeps the names for a later try', async () => {
    const db = await open();
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.doesNotReject(() => fetchCards(db, ['offline card a', 'offline card b']));
    assert.equal(calls.length, 1);
    assert.deepEqual(await getCachedCards(db, ['offline card a', 'offline card b']), []);
    answer = knowing(() => true);
    await fetchCards(db, ['offline card a', 'offline card b']);
    assert.equal(calls.length, 2, 'a failed request does not mark the names as unknown');
    assert.equal((await getCachedCards(db, ['offline card a', 'offline card b'])).length, 2);
  });

  it('stops at an error status, storing nothing from that request', async () => {
    const db = await open();
    answer = () => json({ error: 'nope' }, 503);
    await fetchCards(db, ['server down card']);
    assert.equal(calls.length, 1);
    assert.deepEqual(await getCachedCards(db, ['server down card']), []);
  });

  it('stops after a failed chunk without asking for the chunks behind it', async () => {
    const db = await open();
    const keys = Array.from({ length: COLLECTION_CHUNK + 1 }, (_, i) => `failing chunk ${i}`);
    answer = () => json({}, 500);
    await fetchCards(db, keys);
    assert.equal(calls.length, 1);
  });

  it('makes no request when the signal is already aborted', async () => {
    const db = await open();
    const controller = new AbortController();
    controller.abort();
    await fetchCards(db, ['aborted before card'], { signal: controller.signal });
    assert.equal(calls.length, 0);
    assert.deepEqual(await getCachedCards(db, ['aborted before card']), []);
  });

  it('does not store what arrived after the signal was aborted mid-request', async () => {
    const db = await open();
    const controller = new AbortController();
    answer = (call) => {
      controller.abort();
      return knowing(() => true)(call);
    };
    let found = 0;
    await fetchCards(db, ['aborted during card'], { signal: controller.signal, onFound: () => (found += 1) });
    assert.equal(calls.length, 1);
    assert.equal(found, 0);
    assert.deepEqual(await getCachedCards(db, ['aborted during card']), []);
  });
});

describe('warmCardCache', () => {
  const deck = { name: 'Warm Deck', format: 'Modern', archetype: '', notes: '', colors: '', key_card: '', key_card_image: '' };

  it('fetches every card of every deck list on the device, main deck and sideboard, once', async () => {
    const db = await open();
    await createDeck(db, deck, { label: '', moxfield_url: '', decklist: '4 Warm Bolt\n20 Warm Mountain\n\nSideboard\n2 Warm Moon', notes: '' });
    await createDeck(db, { ...deck, name: 'Second' }, { label: '', moxfield_url: '', decklist: '4 warm bolt\n1 Warm Titan', notes: '' });
    answer = knowing(() => true);
    const stored = await warmCardCache(db);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].identifiers, ['warm bolt', 'warm mountain', 'warm moon', 'warm titan']);
    assert.equal(stored, 4);
    assert.equal((await getCachedCards(db, ['warm bolt', 'warm mountain', 'warm moon', 'warm titan'])).length, 4);
  });

  it('asks only for what is missing from the cache and makes no request when nothing is', async () => {
    const db = await open();
    await createDeck(db, deck, { label: '', moxfield_url: '', decklist: '4 Partly Cached\n4 Partly Missing', notes: '' });
    await putCachedCards(db, [
      {
        name_key: 'partly cached',
        name: 'Partly Cached',
        type_line: 'Instant',
        mana_cost: '{R}',
        mana_value: 1,
        colors: 'R',
        color_identity: 'R',
        keywords: [],
        oracle_text: '',
        legalities: {},
        image_small: '',
        image_normal: '',
        fetched_at: new Date().toISOString(),
      },
    ]);
    answer = knowing(() => true);
    assert.equal(await warmCardCache(db), 1);
    assert.deepEqual(calls[0].identifiers, ['partly missing']);
    assert.equal(await warmCardCache(db), 0);
    assert.equal(calls.length, 1, 'a run with nothing to do makes no request');
  });

  it('refreshes rows that predate the last banned-list announcement', async () => {
    const db = await open();
    await createDeck(db, deck, { label: '', moxfield_url: '', decklist: '4 Stale Card', notes: '' });
    await putCachedCards(db, [
      { name_key: 'stale card', name: 'Stale Card', type_line: '', mana_cost: '', mana_value: 0, colors: '', color_identity: '', keywords: [], oracle_text: '', legalities: { modern: 'legal' }, image_small: '', image_normal: '', fetched_at: '2020-01-01T00:00:00.000Z' },
    ]);
    answer = knowing(() => true);
    assert.equal(await warmCardCache(db), 1);
    assert.deepEqual(calls[0].identifiers, ['stale card']);
    assert.ok((await getCachedCards(db, ['stale card']))[0].fetched_at > '2020-01-01T00:00:00.000Z');
  });

  it('does nothing on a device without deck lists, or when already aborted', async () => {
    const db = await open();
    assert.equal(await warmCardCache(db), 0);
    await createDeck(db, deck, { label: '', moxfield_url: '', decklist: '4 Aborted Warm Card', notes: '' });
    const controller = new AbortController();
    controller.abort();
    assert.equal(await warmCardCache(db, controller.signal), 0);
    assert.equal(calls.length, 0);
  });

  it('keeps what it had when Scryfall cannot be reached', async () => {
    const db = await open();
    await createDeck(db, deck, { label: '', moxfield_url: '', decklist: '4 Unreachable Card', notes: '' });
    answer = () => {
      throw new TypeError('Network request failed');
    };
    assert.equal(await warmCardCache(db), 0);
    assert.equal(calls.length, 1);
  });
});
