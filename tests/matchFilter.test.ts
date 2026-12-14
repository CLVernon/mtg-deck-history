import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { distinctValues, emptyFilters, filterMatches, hasActiveFilters } from '../lib/matchFilter.ts';
import type { MatchWithContext } from '../lib/types.ts';

const base: MatchWithContext = {
  id: 1, uid: 'm', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  deck_id: 1, version_id: 10, opponent_name: 'Alice', event: 'FNM', opponent_deck: 'Amulet Titan',
  game_wins: 2, game_losses: 0, game_draws: 0, play_draw: 'play', mtgo: 0, notes: '', game1_notes: '', game2_notes: '', game3_notes: '',
  sideboarded: '', played_at: '2026-12-01', deck_name: 'Boros', version_number: 1, minor_number: 0, version_label: '',
};
const m = (over: Partial<MatchWithContext>): MatchWithContext => ({ ...base, ...over });
const all = [
  m({ id: 1 }),
  m({ id: 2, opponent_name: 'Bob', opponent_deck: 'Tron', event: 'RCQ', game_wins: 0, game_losses: 2, play_draw: 'draw', game2_notes: 'Karn on 3 was unbeatable' }),
  m({ id: 3, opponent_name: 'Carol', opponent_deck: 'amulet titan', event: 'RCQ', game_wins: 1, game_losses: 1, play_draw: '', version_id: 11, sideboarded: '+2 Wear // Tear' }),
];
const ids = (ms: MatchWithContext[]) => ms.map((x) => x.id);

describe('filterMatches', () => {
  it('returns everything for empty filters', () => {
    assert.deepEqual(ids(filterMatches(all, emptyFilters())), [1, 2, 3]);
    assert.equal(hasActiveFilters(emptyFilters()), false);
  });

  it('searches every text field, case-insensitively, requiring all words', () => {
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), query: 'karn' })), [2]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), query: 'AMULET' })), [1, 3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), query: 'amulet carol' })), [3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), query: 'wear tear' })), [3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), query: 'nothing here' })), []);
  });

  it('filters by version, outcome, play/draw, event and opponent deck', () => {
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), versionId: 11 })), [3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), outcome: 'L' })), [2]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), outcome: 'D' })), [3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), playDraw: 'draw' })), [2]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), event: 'rcq' })), [2, 3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), opponentDeck: 'Amulet Titan' })), [1, 3]);
    assert.deepEqual(ids(filterMatches(all, { ...emptyFilters(), event: 'RCQ', outcome: 'W' })), []);
    assert.equal(hasActiveFilters({ ...emptyFilters(), outcome: 'W' }), true);
  });

  it('lists distinct chip values by frequency, merging case variants', () => {
    assert.deepEqual(distinctValues(all, 'opponent_deck'), ['Amulet Titan', 'Tron']);
    assert.deepEqual(distinctValues(all, 'event'), ['RCQ', 'FNM']);
  });
});
