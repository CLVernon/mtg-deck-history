import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatDaySpan, groupEvents, sameEvent, suggestedEvent } from '../lib/events';

const m = (id: number, event: string, deck_name: string, played_at: string, w = 2, l = 0) => ({
  id,
  event,
  deck_name,
  played_at,
  game_wins: w,
  game_losses: l,
  game_draws: 0,
});

describe('groupEvents', () => {
  it('groups by event name ignoring case, newest event first, and skips matches with no event', () => {
    const events = groupEvents([
      m(1, 'FNM', 'Burn', '2026-12-05'),
      m(2, 'RCQ Leeds', 'Tron', '2026-12-13', 0, 2),
      m(3, 'fnm', 'Burn', '2026-12-12'),
      m(4, '', 'Burn', '2026-12-14'),
      m(5, 'RCQ Leeds', 'Burn', '2026-12-13'),
      m(6, 'RCQ Leeds', 'Tron', '2026-12-12'),
    ]);
    assert.deepEqual(
      events.map((e) => [e.label, e.first, e.last, e.record.matches, e.record.matchWins, e.decks]),
      [
        ['RCQ Leeds', '2026-12-12', '2026-12-13', 3, 2, ['Tron', 'Burn']],
        ['FNM', '2026-12-05', '2026-12-12', 2, 2, ['Burn']],
      ]
    );
  });
});

describe('formatDaySpan', () => {
  it('shortens spans that share a month or a year', () => {
    assert.equal(formatDaySpan('2026-12-14', '2026-12-14'), '14 Dec 2026');
    assert.equal(formatDaySpan('2026-12-13', '2026-12-14'), '13–14 Dec 2026');
    assert.equal(formatDaySpan('2026-11-28', '2026-12-02'), '28 Nov – 2 Dec 2026');
    assert.equal(formatDaySpan('2025-12-31', '2026-01-01'), '31 Dec 2025 – 1 Jan 2026');
    assert.equal(formatDaySpan('soon', 'later'), 'soon – later');
  });
});

describe('suggestedEvent', () => {
  it('takes the event of the newest match played today, if any', () => {
    const today = '2026-12-14';
    assert.equal(suggestedEvent([m(3, ' RCQ ', 'Burn', today), m(2, 'FNM', 'Burn', today)], today), 'RCQ');
    assert.equal(suggestedEvent([m(3, '', 'Burn', today), m(2, 'FNM', 'Burn', today)], today), 'FNM');
    assert.equal(suggestedEvent([m(2, 'FNM', 'Burn', '2026-12-13')], today), '');
    assert.equal(suggestedEvent([], today), '');
  });
});

describe('sameEvent', () => {
  it('ignores case and spacing', () => {
    assert.equal(sameEvent('RCQ  Leeds', 'rcq leeds '), true);
    assert.equal(sameEvent('RCQ Leeds', 'RCQ Leeds 2'), false);
  });
});
