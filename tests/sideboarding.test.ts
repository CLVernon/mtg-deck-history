import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { matchupNotes, planKey, similarGuides, summarizePastPlans, unplannedMatchups } from '../lib/sideboarding.ts';
import type { MatchWithContext, SideboardGuideEntryWithContext } from '../lib/types.ts';

const base: MatchWithContext = {
  id: 1, uid: 'm', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  deck_id: 1, version_id: 10, opponent_name: 'Alice', event: '', event_uid: '', opponent_deck: 'Amulet Titan',
  game_wins: 2, game_losses: 0, game_draws: 0, play_draw: '', notes: '', game1_notes: '', game2_notes: '', game3_notes: '', sideboarded: '', played_at: '2026-12-01',
  deck_name: 'Boros', version_number: 1, minor_number: 0, version_label: '',
};
const m = (over: Partial<MatchWithContext>): MatchWithContext => ({ ...base, ...over });

describe('unplannedMatchups', () => {
  it('lists opponent decks played without a plan, most played first, ignoring case', () => {
    const groups = unplannedMatchups(
      [
        m({ id: 1, opponent_deck: 'Amulet Titan' }),
        m({ id: 2, opponent_deck: 'Tron', game_wins: 0, game_losses: 2 }),
        m({ id: 3, opponent_deck: 'tron' }),
        m({ id: 4, opponent_deck: 'Burn' }),
        m({ id: 5, opponent_deck: '' }),
      ],
      [{ opponent_deck: 'amulet titan ' }]
    );
    assert.deepEqual(
      groups.map((g) => [g.label, g.record.matches, g.record.matchWins]),
      [
        ['Tron', 2, 1],
        ['Burn', 1, 1],
      ]
    );
    assert.deepEqual(unplannedMatchups([], []), []);
  });
});

describe('sideboarding', () => {
  it('compares plans ignoring order, case and blank lines', () => {
    assert.equal(planKey('+2 Wear // Tear\n\n-2 Lightning Bolt '), planKey('-2 lightning bolt\n+2 wear // tear'));
    assert.notEqual(planKey('+2 Wear // Tear'), planKey('+1 Wear // Tear'));
    assert.equal(planKey('\n  \n'), '');
  });

  it('groups identical plans, counts record, and flags the guide', () => {
    const guide = '+2 Wear // Tear\n-2 Lightning Bolt';
    const plans = summarizePastPlans(
      [
        m({ id: 3, sideboarded: '-2 Lightning Bolt\n+2 Wear // Tear', played_at: '2026-12-10', game_wins: 0, game_losses: 2 }),
        m({ id: 2, sideboarded: '+2 Wear // Tear\n-2 Lightning Bolt', played_at: '2026-12-05' }),
        m({ id: 1, sideboarded: '+1 Blood Moon\n-1 Galvanic Discharge', played_at: '2026-12-01', version_id: 9, version_number: 1, minor_number: 1 }),
      ],
      10,
      guide
    );
    assert.equal(plans.length, 2);
    assert.equal(plans[0].count, 2);
    assert.equal(plans[0].record, '1-1');
    assert.equal(plans[0].lastPlayed, '2026-12-10');
    assert.equal(plans[0].matchesGuide, true);
    assert.equal(plans[0].sameVersion, true);
    assert.equal(plans[1].sameVersion, false);
    assert.deepEqual(plans[1].versions, ['v1.1']);
    assert.equal(plans[1].matchesGuide, false);
  });

  it('puts plans used with the selected version first, then the most recent', () => {
    const plans = summarizePastPlans(
      [
        m({ id: 1, sideboarded: 'A', played_at: '2026-12-20', version_id: 9 }),
        m({ id: 2, sideboarded: 'B', played_at: '2026-12-02', version_id: 10 }),
        m({ id: 3, sideboarded: 'C', played_at: '2026-12-10', version_id: 10 }),
      ],
      10,
      ''
    );
    assert.deepEqual(plans.map((p) => p.sideboarded), ['C', 'B', 'A']);
    assert.equal(plans[0].matchesGuide, false);
  });

  it('skips matches whose sideboarding is blank', () => {
    assert.deepEqual(summarizePastPlans([m({ sideboarded: '  ' })], 10, ''), []);
  });
});

describe('similar guides', () => {
  const g = (id: number, version_id: number, opponent_deck: string, cards_in = '+1 Blood Moon', version_number = 1, minor_number = 0): SideboardGuideEntryWithContext => ({
    id, uid: `g${id}`, created_at: '', updated_at: '', version_id, opponent_deck, cards_in, cards_out: '', notes: '',
    deck_id: 1, deck_name: 'Boros', version_number, minor_number, version_label: '',
  });
  // Newest version first, as the repository returns them.
  const entries = [g(5, 20, 'Amulet Titan', '+1 Blood Moon', 2), g(6, 20, 'Tron', '', 2), g(1, 10, 'Amulet Titan'), g(2, 10, 'Titan Shift'), g(3, 10, 'Tron'), g(4, 10, 'Burn')];
  it('offers one plan per opponent deck, the selected version first, then alphabetical', () => {
    assert.deepEqual(similarGuides(entries, 10, '').map((e) => `${e.opponent_deck}@${e.version_id}`), ['Amulet Titan@10', 'Burn@10', 'Titan Shift@10', 'Tron@10']);
    assert.deepEqual(similarGuides(entries, 20, '').map((e) => `${e.opponent_deck}@${e.version_id}`), ['Amulet Titan@20', 'Burn@10', 'Titan Shift@10', 'Tron@10']);
  });
  it('filters on the name and leaves out the matchup being logged', () => {
    assert.deepEqual(similarGuides(entries, 10, 'titan').map((e) => e.opponent_deck), ['Amulet Titan', 'Titan Shift']);
    assert.deepEqual(similarGuides(entries, 10, 'titan', 'Amulet Titan').map((e) => e.opponent_deck), ['Titan Shift']);
    assert.deepEqual(similarGuides(entries, 10, 'nothing'), []);
  });
});

describe('matchup notes', () => {
  it('keeps only matches with notes and labels each game', () => {
    const notes = matchupNotes([
      { ...base, id: 3, played_at: '2026-12-03', game1_notes: 'Mulled to 6.', notes: 'Keep Blood Moon in.', event: 'FNM', play_draw: 'draw', version_number: 1, minor_number: 1 },
      { ...base, id: 2, played_at: '2026-12-02' },
      { ...base, id: 1, played_at: '2026-12-01', game_wins: 0, game_losses: 2, game3_notes: 'n/a', notes: '' },
    ]);
    assert.deepEqual(notes.map((n) => n.matchId), [3, 1]);
    assert.equal(notes[0].heading, 'W 2-0 · v1.1 · FNM · vs Alice · on the draw');
    assert.deepEqual(notes[0].lines, ['Game 1: Mulled to 6.', 'Keep Blood Moon in.']);
    assert.equal(notes[1].heading, 'L 0-2 · v1 · vs Alice');
    assert.deepEqual(notes[1].lines, ['Game 3: n/a']);
  });
});
