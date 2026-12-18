// The sideboard plan modal (guide/new and guide/[entryId]): cards in and out, past plans and notes, save, duplicate, delete.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createGuideEntry, createMatch, listGuideEntries } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { database, openApp, screen, setWindowWidth, waitFor } from './harness';

const boros = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };
const LIST = '4 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Blood Moon\n3 Wear // Tear';
const WARNING = '#f2a600';
const MUTED = '#666666';

function match(playedAt: string, wins: number, losses: number, extra: Partial<MatchInput> = {}): MatchInput {
  return {
    version_id: 1,
    opponent_name: 'Alice',
    event: 'FNM',
    event_uid: `fnm-${playedAt}`,
    opponent_deck: 'Amulet Titan',
    game_wins: wins,
    game_losses: losses,
    game_draws: 0,
    play_draw: 'play',
    notes: '',
    game1_notes: '',
    game2_notes: '',
    game3_notes: '',
    sideboarded: '',
    played_at: playedAt,
    ...extra,
  };
}

/** Boros Energy v1 with a list; three matches vs Amulet Titan, two sideboarded the same way, one differently, one with notes. */
async function seedDeck(db: SQLiteDatabase) {
  await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: LIST, notes: '' });
  await createMatch(db, 1, match('2026-12-05', 2, 0, { sideboarded: '+2 Blood Moon\n-2 Lightning Bolt', game1_notes: 'They kept a slow hand', notes: 'Moon on turn three wins' }));
  await createMatch(db, 1, match('2026-12-06', 1, 2, { sideboarded: '-2 Lightning Bolt\n+2 Blood Moon' }));
  await createMatch(db, 1, match('2026-12-07', 2, 1, { sideboarded: '+3 Wear // Tear\n-3 Mountain', opponent_name: 'Bob' }));
  await createMatch(db, 1, match('2026-12-08', 0, 2, { opponent_deck: 'Eldrazi Tron' }));
}

/** Opens the version page and presses Add matchup, so the modal has a page to return to. */
async function openNewPlan(seed: (db: SQLiteDatabase) => Promise<void> = seedDeck, width = 390) {
  setWindowWidth(width);
  const app = await openApp('/deck/1/version/1', seed);
  await screen.findByText('Sideboard guide');
  await app.user.press(screen.getByRole('button', { name: 'Add matchup' }));
  await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/guide/new'));
  await screen.findByPlaceholderText('e.g. Amulet Titan');
  return app;
}

beforeEach(() => {
  // Suggestion lists float in the Screen's overlay layer, placed by measuring the field; the RN jest mock never
  // answers a measure, so give it a frame (again after every restoreAllMocks).
  const native = require('@react-native/jest-preset/jest/MockNativeMethods').default;
  native.measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 300, 44));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('New plan form', () => {
  test('has the opponent deck field, the two card editors and no plan line until a card is in', async () => {
    await openNewPlan();
    expect(screen.getByText('Opponent deck')).toBeOnTheScreen();
    expect(screen.getByText('Bring in')).toBeOnTheScreen();
    expect(screen.getByText('Take out')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('Add from sideboard')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('Add from main deck')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('Play / draw differences, what matters in the matchup…')).toBeOnTheScreen();
    expect(screen.queryByText(/in, \d+ out/)).toBeNull();
    expect(screen.queryByText(/Add the decklist to this version/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save plan' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Duplicate for another matchup' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete matchup plan' })).toBeNull();
  });

  test('counts each list and sums the plan up, amber when the counts differ', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('Add from sideboard'), 'Blood Moon');
    await user.press(screen.getByRole('button', { name: 'More Blood Moon' }));
    expect(screen.getByText('+2')).toBeOnTheScreen();
    expect(screen.getByText('2 cards')).toBeOnTheScreen();
    const line = screen.getByText('2 in, 0 out: 2 more cards in than out');
    expect(line).toHaveStyle({ color: WARNING });

    await user.type(screen.getByPlaceholderText('Add from main deck'), 'Lightning Bolt');
    expect(screen.getByText('2 in, 1 out: 1 more card in than out')).toHaveStyle({ color: WARNING });
    await user.press(screen.getByRole('button', { name: 'More Lightning Bolt' }));
    expect(screen.getByText('-2')).toBeOnTheScreen();
    expect(screen.getByText('2 in, 2 out')).toHaveStyle({ color: MUTED });
    expect(screen.getAllByText('2 cards')).toHaveLength(2);

    await user.press(screen.getByRole('button', { name: 'More Lightning Bolt' }));
    expect(screen.getByText('2 in, 3 out: 1 more card out than in')).toHaveStyle({ color: WARNING });
    expect(screen.getByText('3 cards')).toBeOnTheScreen();
  });

  test('suggests the sideboard first for Bring in and the main deck first for Take out', async () => {
    const { user } = await openNewPlan();
    const cardNames = /^(Blood Moon|Lightning Bolt|Mountain|Wear \/\/ Tear)$/;
    // Both lists hold cards with an "o"; the order says which section comes first.
    await user.type(screen.getByPlaceholderText('Add from sideboard'), 'o', { skipBlur: true });
    await screen.findByText('Blood Moon');
    expect(screen.getAllByText(cardNames).map((t) => t.props.children)).toEqual(['Blood Moon', 'Lightning Bolt', 'Mountain']);
    await user.press(screen.getByText('Blood Moon'));
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByText('1 in, 0 out: 1 more card in than out')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByText('Mountain')).toBeNull());

    await user.type(screen.getByPlaceholderText('Add from main deck'), 'o', { skipBlur: true });
    await screen.findByText('Mountain');
    expect(screen.getAllByText(cardNames).map((t) => t.props.children)).toEqual(['Lightning Bolt', 'Mountain', 'Blood Moon']);
    await user.press(screen.getByText('Mountain'));
    expect(screen.getByDisplayValue('Mountain')).toBeOnTheScreen();
    expect(screen.getByText('1 in, 1 out')).toBeOnTheScreen();
  });

  test('offers Scryfall names after the version\u2019s own cards', async () => {
    (global.fetch as jest.Mock).mockImplementation(async (url: string | URL) =>
      new Response(JSON.stringify(String(url).includes('/cards/autocomplete') ? { data: ['Blossoming Defense', 'Blood Crypt', 'Blood Moon'] } : { data: [], not_found: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('Add from sideboard'), 'bl', { skipBlur: true });
    await screen.findByText('Blood Crypt');
    // The version's own Blood Moon first (and not repeated from Scryfall), then Scryfall's names.
    expect(screen.getAllByText(/^Blo/).map((t) => t.props.children)).toEqual(['Blood Moon', 'Blossoming Defense', 'Blood Crypt']);
  });

  test('says where suggestions would come from when the version has no list', async () => {
    await openNewPlan(async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '', notes: '' });
    });
    expect(screen.getByText('Add the decklist to this version and its cards are suggested here first.')).toBeOnTheScreen();
  });

  test('refuses a plan without an opponent deck', async () => {
    const { user } = await openNewPlan();
    await user.press(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('Which opponent deck is this plan for?')).toBeOnTheScreen();
    expect(screen).toHavePathname('/deck/1/version/1/guide/new');
    expect(await listGuideEntries(database() as never, 1)).toHaveLength(0);
  });

  test('suggests opponent decks from earlier matches', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'e', { skipBlur: true });
    expect(await screen.findByText('Eldrazi Tron')).toBeOnTheScreen();
    expect(screen.getByText('Amulet Titan')).toBeOnTheScreen();
    await user.press(screen.getByText('Eldrazi Tron'));
    expect(screen.getByDisplayValue('Eldrazi Tron')).toBeOnTheScreen();
  });

  test('saves the plan and the version page lists it', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Eldrazi Tron');
    await user.type(screen.getByPlaceholderText('Add from sideboard'), 'Blood Moon');
    await user.press(screen.getByRole('button', { name: 'More Blood Moon' }));
    await user.type(screen.getByPlaceholderText('Add from main deck'), 'Lightning Bolt');
    await user.press(screen.getByRole('button', { name: 'More Lightning Bolt' }));
    await user.type(screen.getByPlaceholderText('Play / draw differences, what matters in the matchup…'), 'Moon stops Tron');
    await user.press(screen.getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1'));
    const entries = await listGuideEntries(database() as never, 1);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ version_id: 1, opponent_deck: 'Eldrazi Tron', cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt', notes: 'Moon stops Tron' });
    expect(await screen.findByText('+2 Blood Moon\n-2 Lightning Bolt')).toBeOnTheScreen();
    // Eldrazi Tron now has a plan, so only Amulet Titan is still "played without a plan".
    expect(screen.getAllByText('Eldrazi Tron')).toHaveLength(1);
    expect(screen.getByText('Played without a plan')).toBeOnTheScreen();
    expect(screen.getByText('3 matches · 2-1')).toBeOnTheScreen();
  });
});

describe('Past sideboarding and notes', () => {
  test('shows how the deck was sideboarded against that deck before, with how often, the record and the version', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Amulet Titan');
    expect(await screen.findByText('Previously sideboarded vs Amulet Titan')).toBeOnTheScreen();
    // The two matches with the same plan (in either order) are one entry, worded as the newest match had it; the most recently used plan first.
    expect(screen.getByText('-2 Lightning Bolt\n+2 Blood Moon')).toBeOnTheScreen();
    expect(screen.getByText('2 matches (1-1) · last 2026-12-06 · this version')).toBeOnTheScreen();
    expect(screen.getByText('+3 Wear // Tear\n-3 Mountain')).toBeOnTheScreen();
    expect(screen.getByText('1 match (1-0) · last 2026-12-07 · this version')).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Use' })).toHaveLength(2);
    const plans = screen.getAllByText(/^[+-]\d+ /).map((t) => t.props.children);
    expect(plans).toEqual(['+3 Wear // Tear\n-3 Mountain', '-2 Lightning Bolt\n+2 Blood Moon']);
  });

  test('Use copies a past plan into the lists, which then say it is the same as this plan', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Amulet Titan');
    await screen.findByText('Previously sideboarded vs Amulet Titan');
    await user.press(screen.getAllByRole('button', { name: 'Use' })[0]); // the Wear // Tear plan, used most recently
    expect(screen.getByDisplayValue('Wear // Tear')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Mountain')).toBeOnTheScreen();
    expect(screen.getByText('+3')).toBeOnTheScreen();
    expect(screen.getByText('-3')).toBeOnTheScreen();
    expect(screen.getByText('3 in, 3 out')).toBeOnTheScreen();
    expect(screen.getByText('1 match (1-0) · last 2026-12-07 · this version · same as this plan')).toBeOnTheScreen();
    // The other plan now offers to replace the lists rather than fill them.
    expect(screen.queryByRole('button', { name: 'Use' })).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Replace the lists with this' }));
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('Wear // Tear')).toBeNull();
    expect(screen.getByText('2 in, 2 out')).toBeOnTheScreen();
  });

  test('folds out the notes from earlier matches against that deck', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Amulet Titan');
    const header = await screen.findByText('Previous notes vs Amulet Titan (1)');
    expect(screen.queryByText('Game 1: They kept a slow hand')).toBeNull();
    await user.press(header);
    expect(screen.getByText('2026-12-05 · W 2-0 · v1 · FNM · vs Alice · on the play')).toBeOnTheScreen();
    expect(screen.getByText('Game 1: They kept a slow hand')).toBeOnTheScreen();
    expect(screen.getByText('Moon on turn three wins')).toBeOnTheScreen();
    await user.press(header);
    expect(screen.queryByText('Game 1: They kept a slow hand')).toBeNull();
  });

  test('a deck never played has neither past plans nor notes', async () => {
    const { user } = await openNewPlan();
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Eldrazi Tron');
    await waitFor(() => expect(screen.queryByText(/Previously sideboarded/)).toBeNull());
    expect(screen.queryByText(/Previous notes/)).toBeNull();
  });

  test('"Played without a plan" on the version page starts the plan with the deck filled in', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/deck/1/version/1', async (db) => {
      await seedDeck(db);
      await createMatch(db, 1, match('2026-12-09', 2, 0, { opponent_deck: 'Eldrazi Tron', sideboarded: '+1 Blood Moon\n-1 Mountain' }));
    });
    await screen.findByText('Played without a plan');
    await user.press(screen.getByText('Eldrazi Tron'));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/guide/new'));
    expect(await screen.findByDisplayValue('Eldrazi Tron')).toBeOnTheScreen();
    expect(await screen.findByText('Previously sideboarded vs Eldrazi Tron')).toBeOnTheScreen();
    expect(screen.getByText('+1 Blood Moon\n-1 Mountain')).toBeOnTheScreen();
  });
});

describe('Editing a plan', () => {
  const seedWithPlan = async (db: SQLiteDatabase) => {
    await seedDeck(db);
    await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt', notes: 'Keep Moon' });
  };

  async function openPlan() {
    setWindowWidth(390);
    const app = await openApp('/deck/1/version/1', seedWithPlan);
    await screen.findByText('Sideboard guide');
    await app.user.press(screen.getByText('Amulet Titan'));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/guide/1'));
    await screen.findByDisplayValue('Amulet Titan');
    return app;
  }

  test('starts with the plan filled in, marks the matching past plan, and saves changes', async () => {
    const { user } = await openPlan();
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Keep Moon')).toBeOnTheScreen();
    expect(screen.getByText('2 in, 2 out')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Duplicate for another matchup' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete matchup plan' })).toBeOnTheScreen();
    expect(await screen.findByText('2 matches (1-1) · last 2026-12-06 · this version · same as this plan')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'More Blood Moon' }));
    await user.type(screen.getByPlaceholderText('Add from main deck'), 'Mountain');
    expect(screen.getByText('3 in, 3 out')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1'));
    const entries = await listGuideEntries(database() as never, 1);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ opponent_deck: 'Amulet Titan', cards_in: '+3 Blood Moon', cards_out: '-2 Lightning Bolt\n-1 Mountain', notes: 'Keep Moon' });
    expect(await screen.findByText('+3 Blood Moon\n-2 Lightning Bolt\n-1 Mountain')).toBeOnTheScreen();
  });

  test('Delete matchup plan removes it after confirming', async () => {
    const { Alert } = require('react-native');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => buttons?.[buttons.length - 1]?.onPress?.());
    const { user } = await openPlan();
    await user.press(screen.getByRole('button', { name: 'Delete matchup plan' }));
    await waitFor(async () => expect(await listGuideEntries(database() as never, 1)).toHaveLength(0));
    expect(alert).toHaveBeenCalledWith('Delete plan for Amulet Titan?', 'This cannot be undone.', expect.any(Array));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1'));
    expect(await screen.findByText('No sideboard plans yet')).toBeOnTheScreen();
  });

  test('Duplicate for another matchup opens a new plan with the cards and notes but no opponent deck', async () => {
    const { user } = await openPlan();
    await user.press(screen.getByRole('button', { name: 'Duplicate for another matchup' }));
    await waitFor(() => expect(screen).toHavePathnameWithParams('/deck/1/version/1/guide/new?copyFrom=1'));
    expect(await screen.findByDisplayValue('Keep Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('e.g. Amulet Titan').props.value).toBe('');
    await user.type(screen.getByPlaceholderText('e.g. Amulet Titan'), 'Eldrazi Tron');
    await user.press(screen.getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1'));
    await waitFor(async () => expect(await listGuideEntries(database() as never, 1)).toHaveLength(2));
    const entries = await listGuideEntries(database() as never, 1);
    expect(entries.map((e) => e.opponent_deck).sort()).toEqual(['Amulet Titan', 'Eldrazi Tron']);
    expect(entries.find((e) => e.opponent_deck === 'Eldrazi Tron')).toMatchObject({ cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt', notes: 'Keep Moon' });
  });
});
