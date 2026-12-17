import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decklistFileName, formatDecklist, registrationSheetUrl } from '../lib/decklistExport.ts';

const list = {
  main: [
    { quantity: 4, name: 'Lightning Bolt' },
    { quantity: 20, name: 'Mountain' },
  ],
  sideboard: [{ quantity: 2, name: 'Wear // Tear' }],
};

describe('decklist export', () => {
  it('writes the common text format with a Sideboard heading', () => {
    assert.equal(formatDecklist(list), '4 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Wear // Tear');
    assert.equal(formatDecklist({ main: list.main, sideboard: [] }), '4 Lightning Bolt\n20 Mountain');
  });

  it('names the file after the deck and version', () => {
    assert.equal(decklistFileName('Boros Energy', 'v1.1'), 'Boros Energy v1.1.txt');
    assert.equal(decklistFileName('Wear // Tear: the deck?', 'v2'), 'Wear Tear the deck v2.txt');
    assert.equal(decklistFileName('', ''), 'decklist.txt');
  });

  it('links to decklist.org with tab-separated lines and the event', () => {
    const url = new URL(registrationSheetUrl(list, { name: 'RCQ Leeds', date: '2026-12-20' }));
    assert.equal(url.origin + url.pathname, 'https://www.decklist.org/');
    assert.equal(url.searchParams.get('deckmain'), '4\tLightning Bolt\n20\tMountain');
    assert.equal(url.searchParams.get('deckside'), '2\tWear // Tear');
    assert.equal(url.searchParams.get('event'), 'RCQ Leeds');
    assert.equal(url.searchParams.get('eventdate'), '2026-12-20');
    const bare = new URL(registrationSheetUrl({ main: list.main, sideboard: [] }));
    assert.equal(bare.searchParams.has('deckside'), false);
    assert.equal(bare.searchParams.has('event'), false);
  });
});
