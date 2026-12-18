// The deck analytics page (/deck/[id]/analytics): win rates, streak, play vs
// draw and the breakdowns, all limited to one version when one is picked.
// README: "Analytics ... Win rates leave draws out. A match is a win when you
// won more games than you lost."
import type { SQLiteDatabase } from 'expo-sqlite';

import { createVersion } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { openApp, screen } from './harness';
import { cardOf, tile } from './resultsQueries';
import { outcome, seedDeck, seedMatch, VERSION } from './resultsSeed';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const selected = (name: string | RegExp) => screen.getByRole('button', { name, selected: true });


/**
 * Seven matches, known outcomes:
 *   v1: W Alice/Amulet Titan FNM play · L Bob/Tron FNM draw · W Alice/Tron RCQ play
 *   v2: D Cy/Burn RCQ · L Alice/Burn FNM draw · W Bob/Amulet Titan FNM play · W Alice/Amulet Titan FNM play
 * All: 4-2-1, games 9-5. v1: 2-1, v2: 2-1-1.
 */
async function seedAnalytics(db: SQLiteDatabase) {
  const id = await seedDeck(db);
  await createVersion(db, id, VERSION);
  const m = (input: Partial<MatchInput>) => seedMatch(db, id, input);
  await m({ version_id: 1, opponent_name: 'alice', opponent_deck: 'amulet titan', event: 'fnm', event_uid: 'f1', play_draw: 'play', played_at: '2026-12-01', ...outcome('W') });
  await m({ version_id: 1, opponent_name: 'Bob', opponent_deck: 'Tron', event: 'FNM', event_uid: 'f1', play_draw: 'draw', played_at: '2026-12-02', ...outcome('L') });
  await m({ version_id: 1, opponent_name: 'Alice', opponent_deck: 'Tron', event: 'RCQ', event_uid: 'r1', play_draw: 'play', played_at: '2026-12-03', ...outcome('W') });
  await m({ version_id: 2, opponent_name: 'Cy', opponent_deck: 'Burn', event: 'RCQ', event_uid: 'r1', played_at: '2026-12-04', ...outcome('D') });
  await m({ version_id: 2, opponent_name: 'Alice', opponent_deck: 'Burn', event: 'FNM', event_uid: 'f2', play_draw: 'draw', played_at: '2026-12-05', ...outcome('L') });
  await m({ version_id: 2, opponent_name: 'Bob', opponent_deck: 'Amulet Titan', event: 'FNM', event_uid: 'f2', play_draw: 'play', played_at: '2026-12-06', ...outcome('W') });
  await m({ version_id: 2, opponent_name: 'Alice', opponent_deck: 'Amulet Titan', event: 'FNM', event_uid: 'f2', play_draw: 'play', played_at: '2026-12-07', ...outcome('W') });
}

describe('deck analytics', () => {
  test('tiles show matches, match win rate (draws excluded), games and game win rate across all versions', async () => {
    await openApp('/deck/1/analytics', seedAnalytics);
    expect(await screen.findByText('Matches')).toBeOnTheScreen();
    expect(selected('All versions')).toBeOnTheScreen();
    expect(tile('Matches').getByText('7')).toBeOnTheScreen();
    expect(tile('Matches').getByText('4-2-1')).toBeOnTheScreen();
    // 4 wins of 6 decided matches: the draw is left out.
    expect(tile('Match win rate').getByText('67%')).toBeOnTheScreen();
    expect(tile('Games').getByText('9-5')).toBeOnTheScreen();
    expect(tile('Game win rate').getByText('64%')).toBeOnTheScreen();
    expect(screen.getAllByText('draws excluded')).toHaveLength(2);
  });

  test('shows the current streak, recent form and play vs draw', async () => {
    await openApp('/deck/1/analytics', seedAnalytics);
    expect(await screen.findByText('Current streak: 2 wins (all versions)')).toBeOnTheScreen();
    expect(screen.getByText('Recent form')).toBeOnTheScreen();
    expect(screen.getByText('Last 7 matches, oldest to newest')).toBeOnTheScreen();
    expect(screen.getAllByLabelText('Win')).toHaveLength(4);
    expect(screen.getAllByLabelText('Loss')).toHaveLength(2);
    expect(screen.getAllByLabelText('Draw')).toHaveLength(1);

    const playDraw = cardOf('Play vs draw', 'On the play');
    expect(playDraw.getByText('4-0 · 4 matches')).toBeOnTheScreen();
    expect(playDraw.getByText('100%')).toBeOnTheScreen();
    expect(playDraw.getByText('0-2 · 2 matches')).toBeOnTheScreen();
    expect(playDraw.getByText('0%')).toBeOnTheScreen();
    expect(playDraw.getByText('1 match without game 1 recorded')).toBeOnTheScreen();
  });

  test('breaks the record down by version, opponent deck, event and opponent (names grouped ignoring case)', async () => {
    await openApp('/deck/1/analytics', seedAnalytics);
    expect(await screen.findByText('By version')).toBeOnTheScreen();
    expect(screen.getByText('2-1 · 3 matches')).toBeOnTheScreen(); // v1
    expect(screen.getByText('2-1-1 · 4 matches')).toBeOnTheScreen(); // v2

    const byDeck = cardOf('By opponent deck', 'Tron');
    expect(byDeck.getByText('Amulet Titan')).toBeOnTheScreen();
    expect(byDeck.getByText('3-0 · 3 matches')).toBeOnTheScreen();
    expect(byDeck.getByText('100%')).toBeOnTheScreen();
    expect(byDeck.getByText('1-1 · 2 matches')).toBeOnTheScreen(); // Tron
    expect(byDeck.getByText('Burn')).toBeOnTheScreen();
    expect(byDeck.getByText('0-1-1 · 2 matches')).toBeOnTheScreen();
    expect(byDeck.getByText('0%')).toBeOnTheScreen();
    expect(screen.queryByText('amulet titan')).toBeNull();

    const byEvent = cardOf('By event', 'FNM');
    expect(byEvent.getByText('3-2 · 5 matches')).toBeOnTheScreen();
    expect(byEvent.getByText('60%')).toBeOnTheScreen();
    expect(byEvent.getByText('RCQ')).toBeOnTheScreen();
    expect(byEvent.getByText('1-0-1 · 2 matches')).toBeOnTheScreen();

    const byPlayer = cardOf('By opponent', 'Alice');
    expect(byPlayer.getByText('3-1 · 4 matches')).toBeOnTheScreen();
    expect(byPlayer.getByText('75%')).toBeOnTheScreen();
    expect(byPlayer.getByText('Bob')).toBeOnTheScreen();
    expect(byPlayer.getByText('1-1 · 2 matches')).toBeOnTheScreen();
    expect(byPlayer.getByText('Cy')).toBeOnTheScreen();
    expect(byPlayer.getByText('0-0-1 · 1 match')).toBeOnTheScreen();
    expect(byPlayer.getByText('–')).toBeOnTheScreen(); // no decided match, no rate
  });

  test('tapping a version limits everything to it, and the version breakdown goes away', async () => {
    const { user } = await openApp('/deck/1/analytics', seedAnalytics);
    await screen.findByText('By version');
    await user.press(button('v1'));
    expect(selected('v1')).toBeOnTheScreen();
    expect(tile('Matches').getByText('3')).toBeOnTheScreen();
    expect(tile('Matches').getByText('2-1')).toBeOnTheScreen();
    expect(tile('Match win rate').getByText('67%')).toBeOnTheScreen();
    expect(tile('Games').getByText('4-2')).toBeOnTheScreen();
    expect(screen.queryByText('By version')).toBeNull();
    // v1's newest match is a win after a loss: no streak worth mentioning.
    expect(screen.queryByText(/Current streak/)).toBeNull();
    expect(screen.getByText('Last 3 matches, oldest to newest')).toBeOnTheScreen();
    const playDraw = cardOf('Play vs draw', 'On the play');
    expect(playDraw.getByText('2-0 · 2 matches')).toBeOnTheScreen();
    expect(playDraw.getByText('0-1 · 1 match')).toBeOnTheScreen();
    expect(playDraw.queryByText(/without game 1 recorded/)).toBeNull();
    const byDeck = cardOf('By opponent deck', 'Tron');
    expect(byDeck.getByText('1-1 · 2 matches')).toBeOnTheScreen(); // Tron
    expect(byDeck.getByText('1-0 · 1 match')).toBeOnTheScreen(); // Amulet Titan
    expect(screen.queryByText('Burn')).toBeNull();
    expect(screen.queryByText('Cy')).toBeNull();
    expect(cardOf('By opponent', 'Alice').getByText('2-0 · 2 matches')).toBeOnTheScreen();

    await user.press(button('v2'));
    expect(tile('Matches').getByText('4')).toBeOnTheScreen();
    expect(tile('Matches').getByText('2-1-1')).toBeOnTheScreen();
    // 2 of 3 decided, the draw does not count against the rate.
    expect(tile('Match win rate').getByText('67%')).toBeOnTheScreen();
    expect(screen.getByText('Current streak: 2 wins (v2)')).toBeOnTheScreen();

    await user.press(button('All versions'));
    expect(tile('Matches').getByText('7')).toBeOnTheScreen();
    expect(screen.getByText('By version')).toBeOnTheScreen();
  });

  test('tapping a version bar in the breakdown filters to it too', async () => {
    const { user } = await openApp('/deck/1/analytics', seedAnalytics);
    await screen.findByText('By version');
    await user.press(screen.getByText('2-1 · 3 matches'));
    expect(selected('v1')).toBeOnTheScreen();
    expect(tile('Matches').getByText('3')).toBeOnTheScreen();
  });

  test('a version in the URL is preselected, which is how the deck page opens it', async () => {
    const { user } = await openApp('/deck/1', seedAnalytics);
    await user.press((await screen.findAllByRole('button', { name: 'Analytics' }))[0]);
    expect(screen).toHavePathnameWithParams('/deck/1/analytics?version=2');
    expect(await screen.findByText('Matches')).toBeOnTheScreen();
    expect(selected('v2')).toBeOnTheScreen();
    expect(tile('Matches').getByText('4')).toBeOnTheScreen();
  });

  test('a version without matches shows an empty state', async () => {
    const { user } = await openApp('/deck/1/analytics', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { played_at: '2026-12-01', ...outcome('W') });
      await createVersion(db, id, VERSION);
    });
    await screen.findByText('Matches');
    await user.press(button('v2'));
    expect(screen.getByText('No matches for this version')).toBeOnTheScreen();
    expect(screen.queryByText('Matches')).toBeNull();
  });

  test('opponent deck and opponent bars open their pages', async () => {
    const { user, getSearchParams } = await openApp('/deck/1/analytics', seedAnalytics);
    await user.press(await screen.findByText('Amulet Titan'));
    expect(screen).toHaveSegments(['(tabs)', '(decks)', 'opponent-deck', '[name]']);
    expect(getSearchParams()).toMatchObject({ name: 'Amulet Titan' });
  });

  test('opponent bars open the player page', async () => {
    const { user, getSearchParams } = await openApp('/deck/1/analytics', seedAnalytics);
    await user.press(await screen.findByText('Alice'));
    expect(screen).toHaveSegments(['(tabs)', '(decks)', 'player', '[name]']);
    expect(getSearchParams()).toMatchObject({ name: 'Alice' });
  });
});
