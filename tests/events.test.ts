import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  describeDays,
  eventIdOf,
  formatDaySpan,
  groupEvents,
  legacyEventId,
  newEventId,
  resolveEvent,
  sameEvent,
  shiftDay,
  suggestedEvent,
} from '../lib/events';

const m = (id: number, event: string, deck_name: string, played_at: string, w = 2, l = 0, event_uid = '', created_at = `${played_at}T12:00:00.000Z`) => ({
  id,
  event,
  event_uid,
  deck_name,
  played_at,
  created_at,
  game_wins: w,
  game_losses: l,
  game_draws: 0,
});

describe('eventIdOf', () => {
  it('uses the stored id, else name + day (casual play by name alone)', () => {
    assert.equal(eventIdOf({ event: 'FNM', event_uid: 'abc', played_at: '2026-12-12' }), 'abc');
    assert.equal(eventIdOf({ event: ' FNM ', event_uid: '', played_at: '2026-12-12' }), 'fnm|2026-12-12');
    assert.equal(legacyEventId('Casual  Modern', '2026-12-12'), 'casual modern');
    assert.equal(legacyEventId('  ', '2026-12-12'), '');
    assert.match(newEventId(), /^[0-9a-f]{32}$/);
    assert.notEqual(newEventId(), newEventId());
  });
});

describe('groupEvents', () => {
  it('groups by event id, newest last day first, naming each after its newest match', () => {
    const events = groupEvents([
      m(6, 'RCQ Leeds', 'Tron', '2026-12-14', 2, 0, 'rcq'),
      m(5, 'FNM', 'Burn', '2026-12-12', 2, 0, 'fri2'),
      m(4, 'rcq leeds', 'Burn', '2026-12-13', 0, 2, 'rcq'),
      m(3, '', 'Burn', '2026-12-13'),
      m(2, 'FNM', 'Burn', '2026-12-05', 2, 0, 'fri1'),
      m(1, 'FNM', 'Tron', '2026-12-05', 0, 2),
    ]);
    assert.deepEqual(
      events.map((e) => [e.id, e.label, e.first, e.last, e.record.matches, e.record.matchWins, e.decks]),
      [
        ['rcq', 'RCQ Leeds', '2026-12-13', '2026-12-14', 2, 1, ['Tron', 'Burn']],
        ['fri2', 'FNM', '2026-12-12', '2026-12-12', 1, 1, ['Burn']],
        ['fri1', 'FNM (1)', '2026-12-05', '2026-12-05', 1, 1, ['Burn']],
        ['fnm|2026-12-05', 'FNM (2)', '2026-12-05', '2026-12-05', 1, 0, ['Tron']],
      ]
    );
  });

  it('numbers same-name same-day events in the order they were started', () => {
    const events = groupEvents([
      m(2, 'Modern League', 'Burn', '2026-12-12', 2, 0, 'second', '2026-12-12T20:00:00Z'),
      m(1, 'Modern League', 'Burn', '2026-12-12', 2, 0, 'first', '2026-12-12T10:00:00Z'),
    ]);
    assert.deepEqual(
      events.map((e) => [e.id, e.label, e.name]),
      [
        ['second', 'Modern League (2)', 'Modern League'],
        ['first', 'Modern League (1)', 'Modern League'],
      ]
    );
  });

  it('keeps legacy casual matches as one event across days', () => {
    const events = groupEvents([m(2, 'casual', 'Tron', '2026-12-13'), m(1, 'Casual', 'Burn', '2026-12-05')]);
    assert.deepEqual(
      events.map((e) => [e.id, e.label, e.first, e.last, e.record.matches]),
      [['casual', 'casual', '2026-12-05', '2026-12-13', 2]]
    );
  });
});

describe('resolveEvent', () => {
  const events = groupEvents([
    m(4, 'Casual', 'Burn', '2026-11-20', 2, 0, 'cas'),
    m(3, 'RCQ', 'Burn', '2026-12-13', 2, 0, 'rcq'),
    m(2, 'rcq', 'Burn', '2026-12-12', 2, 0, 'rcq'),
    m(1, 'FNM', 'Burn', '2026-12-12', 2, 0, 'fnm'),
  ]);
  it('continues an event of the same name played on that day', () => {
    assert.equal(resolveEvent(events, ' fnm ', '2026-12-12')?.id, 'fnm');
    assert.equal(resolveEvent(events, 'RCQ', '2026-12-13')?.id, 'rcq');
    assert.equal(resolveEvent(events, 'FNM', '2026-12-19'), null);
    assert.equal(resolveEvent(events, 'League', '2026-12-12'), null);
    assert.equal(resolveEvent(events, '', '2026-12-12'), null);
  });
  it('continues casual play whenever it was last played', () => {
    assert.equal(resolveEvent(events, 'casual', '2026-12-25')?.id, 'cas');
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

describe('describeDays and shiftDay', () => {
  it('says today or yesterday for one-day events, else the span', () => {
    assert.equal(describeDays('2026-12-14', '2026-12-14', '2026-12-14'), 'today');
    assert.equal(describeDays('2026-12-13', '2026-12-13', '2026-12-14'), 'yesterday');
    assert.equal(describeDays('2026-12-13', '2026-12-14', '2026-12-14'), '13–14 Dec 2026');
    assert.equal(describeDays('2026-12-01', '2026-12-01', '2026-12-14'), '1 Dec 2026');
  });
  it('moves across month and year ends', () => {
    assert.equal(shiftDay('2026-12-14', -7), '2026-12-07');
    assert.equal(shiftDay('2027-01-02', -3), '2026-12-30');
    assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
    assert.equal(shiftDay('soon', 1), 'soon');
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
