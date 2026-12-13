import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { countCards, deckLinkLabel, isValidHttpUrl, normalizeDeckUrl, parseDecklist } from '../lib/links.ts';

describe('deck links', () => {
  it('adds a scheme when missing', () => {
    assert.equal(normalizeDeckUrl('moxfield.com/decks/abc'), 'https://moxfield.com/decks/abc');
    assert.equal(normalizeDeckUrl('  https://moxfield.com/decks/abc '), 'https://moxfield.com/decks/abc');
    assert.equal(normalizeDeckUrl(''), '');
  });

  it('validates http(s) urls', () => {
    assert.equal(isValidHttpUrl('https://moxfield.com/decks/abc'), true);
    assert.equal(isValidHttpUrl('https://not a url'), false);
    assert.equal(isValidHttpUrl('ftp://x.y'), false);
  });

  it('labels known deck builders', () => {
    assert.equal(deckLinkLabel('https://www.moxfield.com/decks/abc'), 'Open in Moxfield');
    assert.equal(deckLinkLabel('https://archidekt.com/decks/1'), 'Open in Archidekt');
    assert.equal(deckLinkLabel('https://example.org/list'), 'Open on example.org');
  });
});

describe('parseDecklist', () => {
  it('parses main deck and a Sideboard header', () => {
    const parsed = parseDecklist('4 Lightning Bolt\n4x Ragavan, Nimble Pilferer\n\nSideboard\n2 Wear // Tear\n');
    assert.deepEqual(parsed.main, [
      { quantity: 4, name: 'Lightning Bolt' },
      { quantity: 4, name: 'Ragavan, Nimble Pilferer' },
    ]);
    assert.deepEqual(parsed.sideboard, [{ quantity: 2, name: 'Wear // Tear' }]);
    assert.equal(countCards(parsed.main), 8);
  });

  it('treats a blank line as the sideboard split when there is no header', () => {
    const parsed = parseDecklist('20 Mountain\n\n15 Plains');
    assert.equal(countCards(parsed.main), 20);
    assert.equal(countCards(parsed.sideboard), 15);
  });

  it('strips Arena set codes and ignores junk lines', () => {
    const parsed = parseDecklist('Deck\n4 Lightning Bolt (STA) 42\nabout this list\n1 Fable of the Mirror-Breaker (NEO) 141');
    assert.deepEqual(
      parsed.main.map((c) => c.name),
      ['Lightning Bolt', 'Fable of the Mirror-Breaker']
    );
  });
});
