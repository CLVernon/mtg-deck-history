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

  it('reads an MTGO text export: a blank line before the sideboard, Windows line endings', () => {
    const parsed = parseDecklist('4 Lightning Bolt\r\n4 Mountain\r\n\r\n2 Blood Moon\r\n');
    assert.deepEqual(parsed.main, [
      { quantity: 4, name: 'Lightning Bolt' },
      { quantity: 4, name: 'Mountain' },
    ]);
    assert.deepEqual(parsed.sideboard, [{ quantity: 2, name: 'Blood Moon' }]);
  });

  it('reads a Moxfield export: set codes, collector numbers and a SIDEBOARD: header', () => {
    const parsed = parseDecklist('4 Lightning Bolt (MH2) 123\n1 Ragavan, Nimble Pilferer (MH2) 138\n\nSIDEBOARD:\n2 Wear // Tear (DGM) 135\n');
    assert.deepEqual(
      parsed.main.map((c) => c.name),
      ['Lightning Bolt', 'Ragavan, Nimble Pilferer']
    );
    assert.deepEqual(parsed.sideboard, [{ quantity: 2, name: 'Wear // Tear' }]);
  });

  it('drops Moxfield\'s foil marker after the collector number', () => {
    const parsed = parseDecklist('1 Blood Moon (2XM) 108 *F*');
    assert.deepEqual(parsed.main, [{ quantity: 1, name: 'Blood Moon' }]);
  });

  it('reads an Arena export: Deck and Sideboard headers with set codes', () => {
    const parsed = parseDecklist('Deck\n4 Lightning Bolt (STA) 42\n\nSideboard\n2 Blood Moon (DMR) 1\n');
    assert.deepEqual(parsed.main, [{ quantity: 4, name: 'Lightning Bolt' }]);
    assert.deepEqual(parsed.sideboard, [{ quantity: 2, name: 'Blood Moon' }]);
  });

  it('reads plain "4x Card" lines with Main deck / Side headers', () => {
    const parsed = parseDecklist('Main deck:\n4x Lightning Bolt\nSide:\n2x Blood Moon\n');
    assert.deepEqual(parsed.main, [{ quantity: 4, name: 'Lightning Bolt' }]);
    assert.deepEqual(parsed.sideboard, [{ quantity: 2, name: 'Blood Moon' }]);
  });

  it('strips Arena set codes and ignores junk lines', () => {
    const parsed = parseDecklist('Deck\n4 Lightning Bolt (STA) 42\nabout this list\n1 Fable of the Mirror-Breaker (NEO) 141');
    assert.deepEqual(
      parsed.main.map((c) => c.name),
      ['Lightning Bolt', 'Fable of the Mirror-Breaker']
    );
  });
});
