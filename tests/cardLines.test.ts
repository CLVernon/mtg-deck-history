import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatCardLines, joinSideboarded, parseCardLine, parseCardLines, parseDecklist, splitSideboarded } from '../lib/cardLines';

describe('card lines', () => {
  it('reads counts, signs and names in the common spellings', () => {
    assert.deepEqual(parseCardLine('+2 Wear // Tear'), { count: 2, name: 'Wear // Tear' });
    assert.deepEqual(parseCardLine('-1 Lightning Bolt'), { count: 1, name: 'Lightning Bolt' });
    assert.deepEqual(parseCardLine('−3 Galvanic Discharge'), { count: 3, name: 'Galvanic Discharge' });
    assert.deepEqual(parseCardLine('2x Blood Moon'), { count: 2, name: 'Blood Moon' });
    assert.deepEqual(parseCardLine('Blood Moon'), { count: 1, name: 'Blood Moon' });
    assert.equal(parseCardLine('   '), null);
    assert.equal(parseCardLine('+2'), null);
  });
  it('round-trips through the stored text', () => {
    const lines = parseCardLines('+2 Wear // Tear\n\n+1 Blood Moon\n');
    assert.equal(formatCardLines(lines, '+'), '+2 Wear // Tear\n+1 Blood Moon');
    assert.equal(formatCardLines([{ count: 0, name: ' Bolt ' }, { count: 1, name: '' }], '-'), '-1 Bolt');
  });
  it('splits sideboarding text into in and out and joins it back', () => {
    const split = splitSideboarded('+2 Wear // Tear\n-2 Lightning Bolt\nBlood Moon\n-1 Galvanic Discharge');
    assert.deepEqual(split, { cards_in: '+2 Wear // Tear\n+1 Blood Moon', cards_out: '-2 Lightning Bolt\n-1 Galvanic Discharge' });
    assert.equal(joinSideboarded(split.cards_in, split.cards_out), '+2 Wear // Tear\n+1 Blood Moon\n-2 Lightning Bolt\n-1 Galvanic Discharge');
    assert.equal(joinSideboarded('', ''), '');
    assert.equal(joinSideboarded('Wear // Tear', ''), '+1 Wear // Tear');
  });
});

describe('decklist parsing', () => {
  it('reads Moxfield and Arena exports, main deck and sideboard apart', () => {
    const text = `Deck
4 Lightning Bolt (MH2) 123
2x Wear // Tear
1 Blood Moon (2XM) 108 *F*
4 Lightning Bolt

Sideboard
2 Blood Moon
3 Wear // Tear (DMR) 1`;
    assert.deepEqual(parseDecklist(text), { main: ['Lightning Bolt', 'Wear // Tear', 'Blood Moon'], sideboard: [] });
  });
  it('keeps a sideboard apart when its cards are not already in the main deck', () => {
    const text = `4 Lightning Bolt
SB: 2 Blood Moon
// comment
Sideboard (3)
3 Wear // Tear
Galvanic Discharge`;
    assert.deepEqual(parseDecklist(text), { main: ['Lightning Bolt'], sideboard: ['Blood Moon', 'Wear // Tear'] });
  });
});
