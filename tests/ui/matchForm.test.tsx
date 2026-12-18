// The Log match modal (/deck/[id]/match/new) and the match edit page
// (/deck/[id]/match/[matchId]): what the form offers while a match is being
// played and what it writes when saved. README: "Logging a match".
import type { SQLiteDatabase } from 'expo-sqlite';
import { Linking } from 'react-native';

import Colors from '../../constants/Colors';
import { todayISODate } from '../../lib/analytics';
import { formatDaySpan, shiftDay } from '../../lib/events';
import { createGuideEntry, createVersion, getMatch, listMatchesForDeck } from '../../lib/repo';
import { database, openApp, screen } from './harness';
import { outcome, seedDeck, seedMatch, VERSION } from './resultsSeed';

// Suggestion lists float in the Screen's overlay layer, which positions them by
// measuring the anchor; the native measure functions are inert stubs under Jest,
// so the lists are rendered inline instead (the component's own fallback).
jest.mock('@/components/Overlay', () => ({ ...jest.requireActual('@/components/Overlay'), useAnchoredOverlay: () => false }));

// Alert.alert never answers under test; confirmAsync is answered by the test instead.
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn(async () => true), notifyAsync: jest.fn(async () => undefined) }));
const { confirmAsync } = jest.requireMock('@/lib/confirm') as { confirmAsync: jest.Mock };

const today = todayISODate();
const db = () => database() as unknown as SQLiteDatabase;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const selected = (name: string | RegExp) => screen.getByRole('button', { name, selected: true });

/** Opens the deck page and taps Log match, so Save can navigate back like the real flow. */
async function openNewMatch(seed: (db: SQLiteDatabase) => Promise<void>) {
  const app = await openApp('/deck/1', seed);
  await app.user.press(await screen.findByRole('button', { name: 'Log match' }));
  await screen.findByText('Save match');
  expect(screen).toHavePathname('/deck/1/match/new');
  return app;
}

async function saveAndReturn(user: Awaited<ReturnType<typeof openApp>>['user'], label = 'Save match') {
  await user.press(button(label));
  await screen.findByText('Match history');
}

describe('log match: basics', () => {
  test('date defaults to today, the newest version is selected and an older one can be picked', async () => {
    const { user } = await openNewMatch(async (db) => {
      const id = await seedDeck(db);
      await createVersion(db, id, { ...VERSION, label: 'Post-ban' });
    });
    expect(screen.getByText(today)).toBeOnTheScreen();
    expect(selected('v2 · Post-ban')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'v1', selected: true })).toBeNull();

    await user.press(button('v1'));
    expect(selected('v1')).toBeOnTheScreen();
    await user.press(button('Increase Wins'));
    await saveAndReturn(user);

    const rows = await listMatchesForDeck(db(), 1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ version_id: 1, played_at: today, event: '', event_uid: '', game_wins: 1 });
  });

  test('Event, Opponent and Opponent deck suggest what was typed before', async () => {
    const { user } = await openApp('/deck/1/match/new', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { opponent_name: 'Alice', opponent_deck: 'Amulet Titan', event: 'FNM', event_uid: 'fnm-1', played_at: '2026-12-01' });
      await seedMatch(db, id, { opponent_name: 'Bob', opponent_deck: 'Tron', event: 'RCQ Leeds', event_uid: 'rcq-1', played_at: '2026-12-02' });
    });
    await screen.findByText('Save match');

    const event = screen.getByPlaceholderText('FNM, RCQ, Modern Challenge…');
    await user.type(event, 'rc');
    await user.press(await screen.findByText('RCQ Leeds'));
    expect(event.props.value).toBe('RCQ Leeds');

    const opponent = screen.getByPlaceholderText('Player name');
    await user.type(opponent, 'al');
    await user.press(await screen.findByText('Alice'));
    expect(opponent.props.value).toBe('Alice');

    const deck = screen.getByPlaceholderText('e.g. Amulet Titan');
    await user.type(deck, 'tr');
    await user.press(await screen.findByText('Tron'));
    expect(deck.props.value).toBe('Tron');
  });

  test('game steppers work out the result, game 1 play/draw toggles, and notes are saved', async () => {
    const { user } = await openNewMatch(async (db) => {
      await seedDeck(db);
    });
    expect(screen.getByText('Draw')).toBeOnTheScreen();
    await user.press(button('Increase Wins'));
    expect(screen.getByText('Win')).toBeOnTheScreen();
    await user.press(button('Increase Losses'));
    expect(screen.getByText('Draw')).toBeOnTheScreen();
    await user.press(button('Increase Losses'));
    expect(screen.getByText('Loss')).toBeOnTheScreen();
    await user.press(button('Increase Wins'));
    await user.press(button('Increase Wins'));
    expect(screen.getByText('Win')).toBeOnTheScreen();
    expect(screen.getByLabelText('Wins: 3')).toBeOnTheScreen();
    expect(screen.getByLabelText('Losses: 2')).toBeOnTheScreen();
    await user.press(button('Decrease Wins'));
    await user.press(button('Decrease Losses'));
    expect(screen.getByLabelText('Wins: 2')).toBeOnTheScreen();
    expect(button('Decrease Draws')).toBeDisabled();

    await user.press(button('On the draw'));
    expect(selected('On the draw')).toBeOnTheScreen();
    await user.press(button('On the play'));
    expect(selected('On the play')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'On the draw', selected: true })).toBeNull();
    await user.press(button('On the play'));
    expect(screen.queryByRole('button', { name: 'On the play', selected: true })).toBeNull();
    await user.press(button('On the draw'));

    await user.type(screen.getByPlaceholderText('Mulligans, key turns, what decided it…'), 'Kept seven');
    await user.type(screen.getByPlaceholderText('After boarding: what changed?'), 'Moon on three');
    await user.type(screen.getByPlaceholderText('Only if it went to three.'), 'Flooded');
    await user.type(screen.getByPlaceholderText('Overall takeaways, what to try next time…'), 'Board in Moon');
    await saveAndReturn(user);

    const [row] = await listMatchesForDeck(db(), 1);
    expect(row).toMatchObject({
      game_wins: 2,
      game_losses: 1,
      game_draws: 0,
      play_draw: 'draw',
      game1_notes: 'Kept seven',
      game2_notes: 'Moon on three',
      game3_notes: 'Flooded',
      notes: 'Board in Moon',
    });
  });
});

describe('log match: which event the match joins', () => {
  test('New event comes first, then the events of the last week with their days and any casual one', async () => {
    const threeDaysAgo = shiftDay(today, -3);
    const casualDay = shiftDay(today, -40);
    await openApp('/deck/1/match/new', async (db) => {
      const id = await seedDeck(db);
      for (let i = 0; i < 3; i++) await seedMatch(db, id, { event: 'FNM', event_uid: 'fnm-today', played_at: today, ...outcome('W') });
      await seedMatch(db, id, { event: 'League', event_uid: 'league-1', played_at: threeDaysAgo });
      await seedMatch(db, id, { event: 'RCQ', event_uid: 'rcq-1', played_at: shiftDay(today, -10) });
      await seedMatch(db, id, { event: 'Casual Modern', event_uid: 'casual-1', played_at: casualDay });
    });
    await screen.findByText('Save match');

    // The event used earlier today is prefilled and continues that event.
    expect(screen.getByPlaceholderText('FNM, RCQ, Modern Challenge…').props.value).toBe('FNM');
    expect(await screen.findByText('Continues FNM (3 matches so far)')).toBeOnTheScreen();

    const chips = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel ?? '');
    const names = ['New event', 'FNM · today', `League · ${formatDaySpan(threeDaysAgo, threeDaysAgo)}`, `Casual Modern · ${formatDaySpan(casualDay, casualDay)}`];
    for (const name of names) expect(button(name)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /RCQ/ })).toBeNull();
    // Order: New event, then the events, newest logged first.
    const order = names.map((n) => screen.getAllByRole('button').findIndex((b) => screen.getByRole('button', { name: n }) === b));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(chips.length).toBeGreaterThan(0);
    expect(selected('FNM · today')).toBeOnTheScreen();
  });

  test('a name matching an event played that day continues it; any other name starts a new event', async () => {
    const { user } = await openNewMatch(async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { event: 'FNM', event_uid: 'fnm-1', played_at: today });
    });
    const event = screen.getByPlaceholderText('FNM, RCQ, Modern Challenge…');
    await user.clear(event);
    await user.type(event, 'Modern Open');
    expect(await screen.findByText('Starts a new event. Tap one above to add this match to it instead.')).toBeOnTheScreen();
    expect(selected('New event')).toBeOnTheScreen();
    await saveAndReturn(user);

    let rows = await listMatchesForDeck(db(), 1);
    expect(rows[0]).toMatchObject({ event: 'Modern Open' });
    expect(rows[0].event_uid).toMatch(/^[0-9a-f]{32}$/);
    expect(rows[0].event_uid).not.toBe('fnm-1');

    // Case and spacing do not matter when matching the name.
    await user.press(button('Log match'));
    await screen.findByText('Save match');
    const again = screen.getByPlaceholderText('FNM, RCQ, Modern Challenge…');
    await user.clear(again);
    await user.type(again, 'fnm');
    expect(await screen.findByText('Continues FNM (1 match so far)')).toBeOnTheScreen();
    await saveAndReturn(user);
    rows = await listMatchesForDeck(db(), 1);
    expect(rows.filter((m) => m.event_uid === 'fnm-1')).toHaveLength(2);
  });

  test("tapping an event's chip adds the match to it (day two of a tournament)", async () => {
    const yesterday = shiftDay(today, -1);
    const { user } = await openNewMatch(async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { event: 'RCQ Leeds', event_uid: 'rcq-1', played_at: yesterday });
    });
    await user.press(await screen.findByRole('button', { name: 'RCQ Leeds · yesterday' }));
    expect(screen.getByPlaceholderText('FNM, RCQ, Modern Challenge…').props.value).toBe('RCQ Leeds');
    expect(await screen.findByText('Continues RCQ Leeds (1 match so far)')).toBeOnTheScreen();
    expect(selected('RCQ Leeds · yesterday')).toBeOnTheScreen();
    await saveAndReturn(user);

    const rows = await listMatchesForDeck(db(), 1);
    expect(rows.map((m) => m.event_uid)).toEqual(['rcq-1', 'rcq-1']);
    expect(rows[0]).toMatchObject({ event: 'RCQ Leeds', played_at: today });
  });

  test('New event starts a second event with the same name on the same day', async () => {
    const { user } = await openNewMatch(async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { event: 'FNM', event_uid: 'fnm-1', played_at: today });
    });
    expect(await screen.findByText('Continues FNM (1 match so far)')).toBeOnTheScreen();
    await user.press(button('New event'));
    expect(screen.getByText('Starts a new event. Tap one above to add this match to it instead.')).toBeOnTheScreen();
    expect(selected('New event')).toBeOnTheScreen();
    await saveAndReturn(user);

    const rows = await listMatchesForDeck(db(), 1);
    expect(rows.map((m) => m.event)).toEqual(['FNM', 'FNM']);
    expect(rows[0].event_uid).toMatch(/^[0-9a-f]{32}$/);
    expect(rows[0].event_uid).not.toBe('fnm-1');
  });

  test('a casual name continues the existing casual event whatever the date', async () => {
    const { user } = await openNewMatch(async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { event: 'Casual Modern', event_uid: 'casual-1', played_at: shiftDay(today, -40) });
    });
    await user.type(screen.getByPlaceholderText('FNM, RCQ, Modern Challenge…'), 'casual modern');
    expect(await screen.findByText('Continues Casual Modern (1 match so far)')).toBeOnTheScreen();
    await saveAndReturn(user);

    const rows = await listMatchesForDeck(db(), 1);
    expect(rows.map((m) => m.event_uid)).toEqual(['casual-1', 'casual-1']);
  });
});

describe('log match: the opponent', () => {
  test("naming the opponent shows the decks they played before with your record, and the MTGGoldfish link", async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { user } = await openApp('/deck/1/match/new', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { opponent_name: 'Alice', opponent_deck: 'Amulet Titan', played_at: '2026-12-01', ...outcome('W') });
      await seedMatch(db, id, { opponent_name: 'alice', opponent_deck: 'Amulet Titan', played_at: '2026-12-03', ...outcome('L') });
      await seedMatch(db, id, { opponent_name: 'Alice', opponent_deck: 'Tron', played_at: '2026-12-05', ...outcome('W') });
    });
    await screen.findByText('Save match');
    expect(screen.queryByRole('button', { name: /MTGGoldfish/ })).toBeNull();

    await user.type(screen.getByPlaceholderText('Player name'), 'Alice');
    expect(await screen.findByText('Alice has played')).toBeOnTheScreen();
    expect(button('Tron · 1× · 1-0')).toBeOnTheScreen();
    expect(button('Amulet Titan · 2× · 1-1')).toBeOnTheScreen();
    expect(screen.getByText('Your record against them with each deck. Last seen on Tron, 2026-12-05.')).toBeOnTheScreen();

    await user.press(button('Amulet Titan · 2× · 1-1'));
    expect(screen.getByPlaceholderText('e.g. Amulet Titan').props.value).toBe('Amulet Titan');
    expect(selected('Amulet Titan · 2× · 1-1')).toBeOnTheScreen();

    await user.press(button('Look up Alice on MTGGoldfish'));
    expect(openURL).toHaveBeenCalledWith('https://www.mtggoldfish.com/player/Alice');
  });

  test('Previous notes vs that deck fold out with each earlier match’s result, version and event', async () => {
    const { user } = await openApp('/deck/1/match/new', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { opponent_name: 'Alice', opponent_deck: 'Amulet Titan', event: 'FNM', event_uid: 'f1', play_draw: 'play', game_wins: 2, game_losses: 1, game1_notes: 'Kept a two-lander', notes: 'Moon wins', played_at: '2026-12-10' });
      await seedMatch(db, id, { opponent_name: 'Bob', opponent_deck: 'Amulet Titan', played_at: '2026-12-11', ...outcome('L') });
      await seedMatch(db, id, { opponent_name: 'Cy', opponent_deck: 'Tron', notes: 'Not this deck', played_at: '2026-12-12' });
    });
    await screen.findByText('Save match');
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Amulet Titan');
    const fold = await screen.findByRole('button', { name: 'Previous notes vs Amulet Titan (1)' });
    expect(screen.queryByText('Game 1: Kept a two-lander')).toBeNull();
    await user.press(fold);
    expect(screen.getByText('2026-12-10 · W 2-1 · v1 · FNM · vs Alice · on the play')).toBeOnTheScreen();
    expect(screen.getByText('Game 1: Kept a two-lander')).toBeOnTheScreen();
    expect(screen.getByText('Moon wins')).toBeOnTheScreen();
    expect(screen.queryByText('Not this deck')).toBeNull();
  });
});

describe('log match: sideboarding', () => {
  const light = Colors.light;

  test('the sideboard guide for this version and matchup appears and Use this plan fills Brought in / Took out', async () => {
    const { user } = await openNewMatch(async (db) => {
      const id = await seedDeck(db);
      await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon\n+1 Rest in Peace', cards_out: '-3 Thoughtseize', notes: 'Keep Moon in' });
      await createVersion(db, id, VERSION, { kind: 'minor' });
    });
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Amulet Titan');
    // v1.1 is selected by default and has no plan of its own.
    expect(await screen.findByText(/No sideboard guide entry for Amulet Titan in v1\.1/)).toBeOnTheScreen();
    expect(screen.queryByText(/Sideboard guide for Amulet Titan/)).toBeNull();

    await user.press(button('v1'));
    expect(await screen.findByText('Sideboard guide for Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByText('+2 Blood Moon\n+1 Rest in Peace\n-3 Thoughtseize')).toBeOnTheScreen();
    expect(screen.getByText('Keep Moon in')).toBeOnTheScreen();
    expect(screen.queryByText(/in, .* out/)).toBeNull();

    await user.press(button('Use this plan'));
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Rest in Peace')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Thoughtseize')).toBeOnTheScreen();
    expect(screen.getAllByText('3 cards')).toHaveLength(2);
    expect(screen.getByText('3 in, 3 out')).toHaveStyle({ color: light.textSecondary });
    expect(screen.queryByRole('button', { name: 'Use this plan' })).toBeNull();

    await user.press(button('More Blood Moon'));
    expect(screen.getByText('4 cards')).toBeOnTheScreen();
    expect(screen.getByText('4 in, 3 out: 1 more card in than out')).toHaveStyle({ color: light.warning });
    await saveAndReturn(user);

    const [row] = await listMatchesForDeck(db(), 1);
    expect(row).toMatchObject({ version_id: 1, opponent_deck: 'Amulet Titan', sideboarded: '+3 Blood Moon\n+1 Rest in Peace\n-3 Thoughtseize' });
  });

  test('earlier sideboarding plans against that deck are listed with their record, and Use copies one in', async () => {
    const { user } = await openApp('/deck/1/match/new', async (db) => {
      const id = await seedDeck(db);
      await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Thoughtseize', notes: '' });
      await seedMatch(db, id, { opponent_deck: 'Amulet Titan', sideboarded: '+2 Blood Moon\n-2 Thoughtseize', played_at: '2026-12-01', ...outcome('W') });
      await seedMatch(db, id, { opponent_deck: 'amulet titan', sideboarded: '-2 Thoughtseize\n+2 Blood Moon', played_at: '2026-12-10', ...outcome('L') });
      await seedMatch(db, id, { opponent_deck: 'Amulet Titan', sideboarded: '+1 Rest in Peace\n-1 Lightning Bolt', played_at: '2026-12-05', ...outcome('W') });
      await seedMatch(db, id, { opponent_deck: 'Amulet Titan', sideboarded: '', played_at: '2026-12-06', ...outcome('W') });
    });
    await screen.findByText('Save match');
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Amulet Titan');
    expect(await screen.findByText('Previously sideboarded vs Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByText('2 matches (1-1) · last 2026-12-10 · this version · same as guide')).toBeOnTheScreen();
    expect(screen.getByText('1 match (1-0) · last 2026-12-05 · this version · differs from guide')).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Use' })).toHaveLength(2);

    await user.press(screen.getAllByRole('button', { name: 'Use' })[1]);
    expect(screen.getByDisplayValue('Rest in Peace')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getAllByText('1 card')).toHaveLength(2);
    expect(screen.getByText('1 in, 1 out')).toBeOnTheScreen();
    // Once the lists hold something, Use is withdrawn so it cannot wipe them.
    expect(screen.queryByRole('button', { name: 'Use' })).toBeNull();
  });

  test("with no plan for the deck, a similar matchup's plan can be borrowed", async () => {
    const { user } = await openApp('/deck/1/match/new', async (db) => {
      const id = await seedDeck(db);
      await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Thoughtseize', notes: 'Moon them' });
      await createGuideEntry(db, 1, { opponent_deck: 'Burn', cards_in: '', cards_out: '', notes: 'empty plan is not offered' });
      await createVersion(db, id, VERSION, { kind: 'major' });
      await createGuideEntry(db, 2, { opponent_deck: 'Eldrazi Tron', cards_in: '+1 Wear // Tear', cards_out: '-1 Lightning Bolt', notes: '' });
    });
    await screen.findByText('Save match');
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Tron');
    expect(await screen.findByText(/No sideboard guide entry for Tron in v2\. Borrow a similar matchup’s plan:/)).toBeOnTheScreen();
    // The selected version's plans come first, then older ones; empty plans are left out.
    expect(button('Eldrazi Tron · v2')).toBeOnTheScreen();
    expect(button('Amulet Titan · v1')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Burn/ })).toBeNull();

    await user.type(screen.getByPlaceholderText('Search your other plans'), 'amu');
    expect(screen.queryByRole('button', { name: 'Eldrazi Tron · v2' })).toBeNull();
    await user.press(button('Amulet Titan · v1'));
    expect(await screen.findByText('Sideboard guide for Amulet Titan (v1)')).toBeOnTheScreen();
    expect(screen.getByText('Borrowed from a similar matchup; check it fits Tron.')).toBeOnTheScreen();
    expect(screen.getByText('+2 Blood Moon\n-2 Thoughtseize')).toBeOnTheScreen();
    expect(screen.getByText('Moon them')).toBeOnTheScreen();

    await user.press(button('Pick another'));
    expect(screen.queryByText(/Sideboard guide for/)).toBeNull();
    await user.press(button('Amulet Titan · v1'));
    await user.press(await screen.findByRole('button', { name: 'Use this plan' }));
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Thoughtseize')).toBeOnTheScreen();
    expect(screen.getByText('2 in, 2 out')).toBeOnTheScreen();
  });

  test("Brought in / Took out suggest the deck's own cards and show their counts and the in/out line", async () => {
    const { user } = await openNewMatch(async (db) => {
      await seedDeck(db);
    });
    expect(screen.getByText('Brought in')).toBeOnTheScreen();
    expect(screen.getByText('Took out')).toBeOnTheScreen();
    expect(screen.queryByText(/in, .* out/)).toBeNull();

    // Sideboard cards are offered first for Brought in, before anything is typed.
    const bringIn = screen.getByPlaceholderText('Add from sideboard');
    await user.type(bringIn, '', { skipBlur: true });
    expect(await screen.findByText('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByText('Rest in Peace')).toBeOnTheScreen();
    expect(screen.getByText('Wear // Tear')).toBeOnTheScreen();
    await user.press(screen.getByText('Blood Moon'));
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByText('1 card')).toBeOnTheScreen();
    expect(screen.getByText('1 in, 0 out: 1 more card in than out')).toHaveStyle({ color: light.warning });
    await user.press(button('More Blood Moon'));
    expect(screen.getByText('2 cards')).toBeOnTheScreen();
    expect(screen.getByText('2 in, 0 out: 2 more cards in than out')).toBeOnTheScreen();

    // Main-deck cards come first for Took out.
    const takeOut = screen.getByPlaceholderText('Add from main deck');
    await user.type(takeOut, '', { skipBlur: true });
    await user.press(await screen.findByText('Lightning Bolt'));
    await user.press(button('More Lightning Bolt'));
    expect(screen.getAllByText('2 cards')).toHaveLength(2);
    expect(screen.getByText('2 in, 2 out')).toHaveStyle({ color: light.textSecondary });

    await user.press(button('Remove Lightning Bolt'));
    expect(screen.getByText('2 in, 0 out: 2 more cards in than out')).toBeOnTheScreen();
    await user.type(screen.getByPlaceholderText('Add from main deck'), '', { skipBlur: true });
    await user.press(await screen.findByText('Thoughtseize'));
    await user.press(button('More Thoughtseize'));
    await saveAndReturn(user);

    const [row] = await listMatchesForDeck(db(), 1);
    expect(row.sideboarded).toBe('+2 Blood Moon\n-2 Thoughtseize');
  });
});

describe('editing a match', () => {
  const seedEditable = async (db: SQLiteDatabase) => {
    const id = await seedDeck(db);
    await createVersion(db, id, { ...VERSION, label: 'Post-ban' });
    await seedMatch(db, id, {
      version_id: 1,
      opponent_name: 'Alice',
      opponent_deck: 'Amulet Titan',
      event: 'FNM',
      event_uid: 'fnm-1',
      play_draw: 'play',
      game_wins: 2,
      game_losses: 1,
      game1_notes: 'Kept seven',
      notes: 'Moon wins',
      sideboarded: '+2 Blood Moon\n-2 Thoughtseize',
      played_at: '2026-12-10',
    });
  };

  test('the match page shows the saved values and Save changes updates the row', async () => {
    const { user } = await openApp('/deck/1/match/1', seedEditable);
    expect(await screen.findByText('Save changes')).toBeOnTheScreen();
    expect(selected('v1')).toBeOnTheScreen();
    expect(screen.getByText('2026-12-10')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('FNM')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Alice')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Kept seven')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Moon wins')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Thoughtseize')).toBeOnTheScreen();
    expect(screen.getByText('2 in, 2 out')).toBeOnTheScreen();
    expect(screen.getByLabelText('Wins: 2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Losses: 1')).toBeOnTheScreen();
    expect(screen.getByText('Win')).toBeOnTheScreen();
    expect(selected('On the play')).toBeOnTheScreen();
    expect(await screen.findByText('Stays in FNM')).toBeOnTheScreen();
    expect(button('Delete match')).toBeOnTheScreen();

    await user.press(button('Increase Losses'));
    expect(screen.getByText('Draw')).toBeOnTheScreen();
    await user.press(button('v2 · Post-ban'));
    await user.type(screen.getByDisplayValue('Moon wins'), ' next time too');
    await user.press(button('Save changes'));

    const row = await getMatch(db(), 1);
    expect(row).toMatchObject({ version_id: 2, game_wins: 2, game_losses: 2, notes: 'Moon wins next time too', event_uid: 'fnm-1', opponent_name: 'Alice' });
  });

  test('Delete match asks first and removes the row (with a tombstone for sync)', async () => {
    const { user } = await openApp('/deck/1/match/1', seedEditable);
    await screen.findByText('Save changes');
    const uid = (await getMatch(db(), 1))!.uid;

    confirmAsync.mockResolvedValueOnce(false);
    await user.press(button('Delete match'));
    expect(confirmAsync).toHaveBeenCalledWith('Delete this match?', 'This cannot be undone.', 'Delete');
    expect(await getMatch(db(), 1)).not.toBeNull();

    await user.press(button('Delete match'));
    await screen.findByText(/Match not found|Match history|Boros Energy/);
    expect(await getMatch(db(), 1)).toBeNull();
    expect(database().raw.prepare('SELECT uid, kind FROM tombstones').all()).toEqual([{ uid, kind: 'match' }]);
  });
});
