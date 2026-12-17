import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { deckSizeRule, describeDeckSize } from '../lib/deckRules.ts';

describe('deck size rules', () => {
  it('knows the common formats and defaults to 60 cards', () => {
    assert.deepEqual(deckSizeRule('Modern'), { minimum: 60, sideboardMax: 15 });
    assert.deepEqual(deckSizeRule(''), { minimum: 60, sideboardMax: 15 });
    assert.deepEqual(deckSizeRule('Commander'), { minimum: 100, sideboardMax: 0 });
    assert.equal(deckSizeRule('Limited').minimum, 40);
  });

  it('describes totals and what is off', () => {
    const rule = deckSizeRule('Modern');
    assert.deepEqual(describeDeckSize(60, 15, rule), { main: '60 cards', mainOk: true, side: '15 cards', sideOk: true });
    assert.equal(describeDeckSize(56, 1, rule).main, '56 cards · 4 more for 60');
    assert.equal(describeDeckSize(56, 1, rule).side, '1 card');
    assert.equal(describeDeckSize(61, 17, rule).side, '17 cards · 2 over the limit of 15');
    assert.equal(describeDeckSize(100, 1, deckSizeRule('Commander')).side, '1 card · this format has no sideboard');
  });
});
