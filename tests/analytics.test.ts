import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  currentStreak,
  formatRate,
  formatRecord,
  gameWinRate,
  groupBy,
  isISODate,
  matchOutcome,
  matchWinRate,
  playDrawSplit,
  recentForm,
  summarize,
  todayISODate,
} from '../lib/analytics.ts';

const m = <T extends Record<string, string>>(
  w: number,
  l: number,
  d: number,
  played_at: string,
  extra: T = {} as T,
  id?: number
) => ({
  game_wins: w,
  game_losses: l,
  game_draws: d,
  played_at,
  id,
  ...extra,
});

describe('matchOutcome', () => {
  it('derives the match result from game counts', () => {
    assert.equal(matchOutcome(m(2, 1, 0, '2026-01-01')), 'W');
    assert.equal(matchOutcome(m(1, 2, 0, '2026-01-01')), 'L');
    assert.equal(matchOutcome(m(1, 1, 1, '2026-01-01')), 'D');
    assert.equal(matchOutcome(m(0, 0, 0, '2026-01-01')), 'D');
  });
});

describe('summarize', () => {
  it('counts matches and games', () => {
    const r = summarize([m(2, 0, 0, '2026-01-01'), m(1, 2, 0, '2026-01-02'), m(1, 1, 1, '2026-01-03')]);
    assert.deepEqual(r, {
      matches: 3,
      matchWins: 1,
      matchLosses: 1,
      matchDraws: 1,
      gameWins: 4,
      gameLosses: 3,
      gameDraws: 1,
    });
    assert.equal(matchWinRate(r), 0.5);
    assert.equal(gameWinRate(r), 4 / 7);
    assert.equal(formatRecord(r), '1-1-1');
    assert.equal(formatRecord(r, 'game'), '4-3-1');
  });

  it('returns null rates with no decided results', () => {
    const r = summarize([]);
    assert.equal(matchWinRate(r), null);
    assert.equal(formatRate(matchWinRate(r)), '–');
    assert.equal(formatRecord(r), '0-0');
  });

  it('formats rates as rounded percentages', () => {
    assert.equal(formatRate(0.666), '67%');
    assert.equal(formatRate(1), '100%');
  });
});

describe('groupBy', () => {
  it('merges keys that differ only by case and whitespace', () => {
    const groups = groupBy(
      [
        m(2, 0, 0, '2026-01-01', { deck: 'Amulet Titan' }),
        m(0, 2, 0, '2026-01-02', { deck: ' amulet  titan' }),
        m(2, 1, 0, '2026-01-03', { deck: 'Boros Energy' }),
      ],
      (x) => x.deck
    );
    assert.equal(groups.length, 2);
    assert.equal(groups[0].label, 'Amulet Titan');
    assert.equal(groups[0].record.matches, 2);
    assert.equal(groups[1].label, 'Boros Energy');
  });

  it('sorts by match count, then win rate, then label', () => {
    const groups = groupBy(
      [
        m(0, 2, 0, '2026-01-01', { k: 'b' }),
        m(2, 0, 0, '2026-01-01', { k: 'a' }),
        m(2, 0, 0, '2026-01-01', { k: 'c' }),
        m(2, 0, 0, '2026-01-01', { k: 'c' }),
      ],
      (x) => x.k
    );
    assert.deepEqual(
      groups.map((g) => g.label),
      ['c', 'a', 'b']
    );
  });

  it('labels empty keys', () => {
    const groups = groupBy([m(1, 0, 0, '2026-01-01', { k: '' })], (x) => x.k, (x) => x.k, { emptyLabel: 'Unknown' });
    assert.equal(groups[0].label, 'Unknown');
    assert.equal(groups[0].key, '');
  });
});

describe('recentForm and currentStreak', () => {
  const matches = [
    m(2, 0, 0, '2026-01-01', {}, 1),
    m(0, 2, 0, '2026-01-03', {}, 2),
    m(2, 1, 0, '2026-01-02', {}, 3),
    m(2, 1, 0, '2026-01-03', {}, 4),
  ];

  it('orders by date then id, oldest first', () => {
    assert.deepEqual(recentForm(matches), ['W', 'W', 'L', 'W']);
    assert.deepEqual(recentForm(matches, 2), ['L', 'W']);
  });

  it('counts the streak from the most recent match', () => {
    assert.deepEqual(currentStreak(matches), { outcome: 'W', length: 1 });
    assert.deepEqual(currentStreak([m(0, 2, 0, '2026-01-01'), m(0, 2, 0, '2026-01-02')]), { outcome: 'L', length: 2 });
    assert.equal(currentStreak([]), null);
  });
});

describe('dates', () => {
  it('validates ISO dates', () => {
    assert.equal(isISODate('2026-02-28'), true);
    assert.equal(isISODate('2026-02-30'), false);
    assert.equal(isISODate('26-02-28'), false);
    assert.equal(isISODate(todayISODate()), true);
  });

  it('formats today in local time', () => {
    assert.equal(todayISODate(new Date(2026, 0, 5)), '2026-01-05');
  });
});

describe('playDrawSplit', () => {
  it('splits records by game 1 play/draw and counts unknowns', () => {
    const split = playDrawSplit([
      { ...m(2, 0, 0, '2026-01-01'), play_draw: 'play' },
      { ...m(0, 2, 0, '2026-01-02'), play_draw: 'play' },
      { ...m(2, 1, 0, '2026-01-03'), play_draw: 'draw' },
      m(2, 1, 0, '2026-01-04'),
    ]);
    assert.equal(split.play.matches, 2);
    assert.equal(split.play.matchWins, 1);
    assert.equal(split.draw.matches, 1);
    assert.equal(split.draw.matchWins, 1);
    assert.equal(split.unknown, 1);
  });
});
