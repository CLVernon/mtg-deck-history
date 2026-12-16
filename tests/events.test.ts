import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { eventKey, eventTitle, formatDay, formatDaySpan, groupEvents, isCasualEvent, sameEvent, suggestedEvent } from '../lib/events';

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
  it('groups by event name (ignoring case) and day, newest day first, and skips matches with no event', () => {
    const events = groupEvents([
      m(1, 'FNM', 'Burn', '2026-12-05'),
      m(2, 'RCQ Leeds', 'Tron', '2026-12-13', 0, 2),
      m(3, 'fnm', 'Burn', '2026-12-12'),
      m(4, '', 'Burn', '2026-12-14'),
      m(5, 'RCQ Leeds', 'Burn', '2026-12-13'),
      m(6, 'RCQ Leeds', 'Tron', '2026-12-12'),
      m(7, ' fnm ', 'Tron', '2026-12-12'),
    ]);
    assert.deepEqual(
      events.map((e) => [e.label, e.name, e.date, e.record.matches, e.record.matchWins, e.decks]),
      [
        ['RCQ Leeds - 13 Dec 2026', 'RCQ Leeds', '2026-12-13', 2, 1, ['Burn', 'Tron']],
        ['fnm - 12 Dec 2026', 'fnm', '2026-12-12', 2, 2, ['Burn', 'Tron']],
        ['RCQ Leeds - 12 Dec 2026', 'RCQ Leeds', '2026-12-12', 1, 1, ['Tron']],
        ['FNM - 5 Dec 2026', 'FNM', '2026-12-05', 1, 1, ['Burn']],
      ]
    );
  });

  it('keeps casual play as one event across days, titled by name alone', () => {
    const events = groupEvents([
      m(1, 'Casual', 'Burn', '2026-12-05'),
      m(2, 'FNM', 'Tron', '2026-12-12'),
      m(3, 'casual', 'Tron', '2026-12-13'),
      m(4, 'Casual Modern night', 'Burn', '2026-11-20'),
      m(5, 'Casual Modern night', 'Burn', '2026-11-27'),
    ]);
    assert.deepEqual(
      events.map((e) => [e.label, e.date, e.first, e.last, e.record.matches]),
      [
        ['Casual', null, '2026-12-05', '2026-12-13', 2],
        ['FNM - 12 Dec 2026', '2026-12-12', '2026-12-12', '2026-12-12', 1],
        ['Casual Modern night', null, '2026-11-20', '2026-11-27', 2],
      ]
    );
  });

  it('orders events of one day by matches played, then name', () => {
    const events = groupEvents([
      m(1, 'League', 'Burn', '2026-12-12'),
      m(2, 'FNM', 'Burn', '2026-12-12'),
      m(3, 'Draft', 'Burn', '2026-12-12'),
      m(4, 'Draft', 'Burn', '2026-12-12'),
    ]);
    assert.deepEqual(
      events.map((e) => e.label),
      ['Draft - 12 Dec 2026', 'FNM - 12 Dec 2026', 'League - 12 Dec 2026']
    );
  });
});

describe('eventKey and eventTitle', () => {
  it('key the same name on different days apart and ignore case and spacing', () => {
    assert.equal(eventKey('FNM', '2026-12-12'), eventKey(' fnm ', '2026-12-12'));
    assert.notEqual(eventKey('FNM', '2026-12-12'), eventKey('FNM', '2026-12-05'));
    assert.equal(eventKey('  ', '2026-12-12'), '');
    assert.equal(eventTitle(' RCQ Leeds ', '2026-12-13'), 'RCQ Leeds - 13 Dec 2026');
    assert.equal(eventTitle('RCQ Leeds', null), 'RCQ Leeds');
    assert.equal(eventTitle(' Casual Legacy ', '2026-12-13'), 'Casual Legacy');
    assert.equal(eventKey('Casual', '2026-12-12'), eventKey('casual ', '2026-12-05'));
    assert.equal(isCasualEvent('Friday casuals'), true);
    assert.equal(isCasualEvent('FNM'), false);
    assert.equal(formatDay('2026-12-13'), '13 Dec 2026');
    assert.equal(formatDay('soon'), 'soon');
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
