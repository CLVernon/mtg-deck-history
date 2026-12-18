import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DECK_OPTIONS } from '../lib/deckOptions';

describe('DECK_OPTIONS', () => {
  it('offers the common formats the README names, Modern among them', () => {
    for (const f of ['Standard', 'Pioneer', 'Modern', 'Legacy', 'Vintage', 'Pauper', 'Commander', 'Limited']) {
      assert.ok(DECK_OPTIONS.format.includes(f), f);
    }
  });

  it('offers the common archetypes', () => {
    for (const a of ['Aggro', 'Midrange', 'Control', 'Combo', 'Tempo']) {
      assert.ok(DECK_OPTIONS.archetype.includes(a), a);
    }
  });

  it('has no duplicates (ignoring case) and no blank entries in either list', () => {
    for (const field of ['format', 'archetype'] as const) {
      const list = DECK_OPTIONS[field];
      assert.ok(list.length > 0);
      assert.equal(new Set(list.map((v) => v.toLowerCase())).size, list.length, field);
      assert.ok(list.every((v) => v.trim() === v && v !== ''), field);
    }
  });

  it('names the Limited and Commander formats that the deck-size minimums depend on', () => {
    assert.ok(DECK_OPTIONS.format.includes('Limited'));
    assert.ok(DECK_OPTIONS.format.includes('Commander'));
  });
});
