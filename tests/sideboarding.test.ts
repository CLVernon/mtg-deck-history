import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planKey, summarizePastPlans } from '../lib/sideboarding.ts';
import type { MatchWithContext } from '../lib/types.ts';

const base: MatchWithContext = {
  id: 1, uid: 'm', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  deck_id: 1, version_id: 10, opponent_name: 'Alice', event: '', opponent_deck: 'Amulet Titan',
  game_wins: 2, game_losses: 0, game_draws: 0, play_draw: '', notes: '', game1_notes: '', game2_notes: '', game3_notes: '', sideboarded: '', played_at: '2026-12-01',
  deck_name: 'Boros', version_number: 1, minor_number: 0, version_label: '',
};
const m = (over: Partial<MatchWithContext>): MatchWithContext => ({ ...base, ...over });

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
