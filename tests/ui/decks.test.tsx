// The Decks tab: the list of decks, their cards and the ways into the deck forms.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createMatch, createVersion } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { database, openApp, screen, setWindowWidth, waitFor, within } from './harness';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => store.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void store.set(key, value),
    deleteItemAsync: async (key: string) => void store.delete(key),
  };
});

const boros = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };
const amulet = { name: 'Amulet Titan', format: 'Modern', archetype: 'Ramp', notes: '', colors: 'G', key_card: '', key_card_image: '' };
const v1 = { label: 'RCQ list', moxfield_url: '', decklist: '4 Lightning Bolt\n20 Mountain', notes: '' };

function match(versionId: number, wins: number, losses: number, playedAt: string, extra: Partial<MatchInput> = {}): MatchInput {
  return {
    version_id: versionId,
    opponent_name: 'Alice',
    event: 'FNM',
    event_uid: `evt-${playedAt}`,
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

/** Boros Energy with v1 (1-2) and v2 "Post-ban" (2-1) played last on 2026-12-10; Amulet Titan with one win on 2026-12-15. */
async function seedTwoDecks(db: SQLiteDatabase) {
  const borosId = await createDeck(db, boros, v1);
  const v2Id = await createVersion(db, borosId, { label: 'Post-ban', moxfield_url: '', decklist: '4 Lightning Bolt\n20 Mountain', notes: '' }, { kind: 'major' });
  await createMatch(db, borosId, match(1, 2, 0, '2026-11-01'));
  await createMatch(db, borosId, match(1, 0, 2, '2026-11-02'));
  await createMatch(db, borosId, match(1, 1, 2, '2026-11-03'));
  await createMatch(db, borosId, match(v2Id, 2, 1, '2026-12-08'));
  await createMatch(db, borosId, match(v2Id, 2, 0, '2026-12-09'));
  await createMatch(db, borosId, match(v2Id, 0, 2, '2026-12-10'));
  const amuletId = await createDeck(db, amulet, v1);
  await createMatch(db, amuletId, match(2 + 1, 2, 1, '2026-12-15', { opponent_deck: 'Boros Energy' }));
  return { borosId, amuletId, v2Id };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Decks tab with no decks', () => {
  test('shows the empty state and "Add your first deck" opens the new deck form', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/');
    expect(await screen.findByText('No decks yet')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add your first deck' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/new'));
    expect(await screen.findByPlaceholderText('e.g. Boros Energy')).toBeOnTheScreen();
  });
});

describe('Decks tab with decks', () => {
  test('lists decks most recently played first with format, archetype, current version and record', async () => {
    setWindowWidth(390);
    await openApp('/', seedTwoDecks);
    expect(await screen.findByText('Boros Energy')).toBeOnTheScreen();
    // Order: Amulet Titan (played 15 Dec) before Boros Energy (10 Dec).
    const names = screen.getAllByText(/^(Boros Energy|Amulet Titan)$/).map((n) => n.props.children);
    expect(names).toEqual(['Amulet Titan', 'Boros Energy']);

    expect(screen.getAllByText('Modern')).toHaveLength(2);
    expect(screen.getByText('Aggro')).toBeOnTheScreen();
    expect(screen.getByText('Ramp')).toBeOnTheScreen();
    // The current version and the record with it.
    expect(screen.getByText('Current v2 · Post-ban')).toBeOnTheScreen();
    expect(screen.getByText('Current v1 · RCQ list')).toBeOnTheScreen();
    expect(screen.getByText('v2 win rate')).toBeOnTheScreen();
    expect(screen.getByText('67%')).toBeOnTheScreen();
    expect(screen.getByText('2-1')).toBeOnTheScreen();
    expect(screen.getByText('3 matches')).toBeOnTheScreen();
    expect(screen.getByText('Last played 2026-12-10')).toBeOnTheScreen();
    expect(screen.getByText('Last played 2026-12-15')).toBeOnTheScreen();
  });

  test('shows the all-time record line when older versions have matches', async () => {
    setWindowWidth(390);
    await openApp('/', seedTwoDecks);
    expect(await screen.findByText('All versions: 3-3 · 50% over 6 matches')).toBeOnTheScreen();
    // A deck with a single version says so instead.
    expect(screen.getByText('1 version')).toBeOnTheScreen();
  });

  test('the page subtitle on a wide screen sums up the current versions', async () => {
    setWindowWidth(1440);
    await openApp('/', seedTwoDecks);
    expect(await screen.findByText('2 decks · 4 matches on current versions · 75%')).toBeOnTheScreen();
  });

  test('a deck card with matches draws its colour pips with the identity name', async () => {
    setWindowWidth(390);
    await openApp('/', seedTwoDecks);
    await screen.findByText('Boros Energy');
    expect(screen.getByLabelText('Boros')).toBeOnTheScreen();
    expect(screen.getByLabelText('Mono-green')).toBeOnTheScreen();
  });

  test('"Log match" on a deck card opens the log match form for that deck', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/', seedTwoDecks);
    await screen.findByText('Boros Energy');
    const buttons = screen.getAllByRole('button', { name: 'Log match' });
    expect(buttons).toHaveLength(2);
    // Cards are in order Amulet Titan, Boros Energy, so the second button belongs to Boros (deck 1).
    await user.press(buttons[1]);
    await waitFor(() => expect(screen).toHavePathname('/deck/1/match/new'));
    expect(await screen.findByPlaceholderText('Player name')).toBeOnTheScreen();
  });

  test('tapping a deck card opens its page', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/', seedTwoDecks);
    await user.press(await screen.findByText('Amulet Titan'));
    await waitFor(() => expect(screen).toHavePathname('/deck/2'));
    expect(await screen.findByText('1-0 · 1 match with v1')).toBeOnTheScreen();
  });

  test('a deck without a version offers to add one instead of logging a match', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/', async (db) => {
      await createDeck(db, boros);
    });
    expect(await screen.findByText('No versions yet')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add a version to log matches' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/new'));
  });
});

describe('New deck entry points', () => {
  test('phone: the header has a New deck button and the menu drawer lists New deck', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/', seedTwoDecks);
    await screen.findByText('Boros Energy');
    await user.press(screen.getByRole('button', { name: 'Menu' }));
    const drawerItem = await screen.findByText('New deck');
    await user.press(drawerItem);
    await waitFor(() => expect(screen).toHavePathname('/deck/new'));
    expect(await screen.findByPlaceholderText('e.g. Boros Energy')).toBeOnTheScreen();
  });

  test('phone: the header icon button opens the new deck form', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/', seedTwoDecks);
    await screen.findByText('Boros Energy');
    await user.press(screen.getAllByLabelText('New deck')[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/new'));
  });

  test('desktop: the side rail and the page header both offer New deck', async () => {
    setWindowWidth(1440);
    const { user } = await openApp('/', seedTwoDecks);
    await screen.findByText('Boros Energy');
    const buttons = screen.getAllByRole('button', { name: 'New deck' });
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    await user.press(buttons[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/new'));
  });
});

describe('Offline banner', () => {
  test('a signed-in device that cannot reach the sync server says changes will sync later', async () => {
    setWindowWidth(390);
    const { saveCloudSyncConfig } = require('../../lib/syncStore');
    const { SYNC_SERVER_URL } = require('../../constants/app');
    await saveCloudSyncConfig({ url: SYNC_SERVER_URL, token: 'tok', user: { id: 'u1', name: 'Cal' }, autoSync: true });
    const previous = global.fetch as jest.Mock;
    previous.mockImplementation(async (url: string | URL) => {
      if (String(url).startsWith(SYNC_SERVER_URL)) throw new TypeError('Network request failed');
      return new Response('{"data":[],"not_found":[]}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    await openApp('/', seedTwoDecks);
    expect(await screen.findByText('Offline · changes will sync when you are back online')).toBeOnTheScreen();
    expect(database().raw.prepare('SELECT COUNT(*) AS n FROM decks').get()).toEqual({ n: 2 });
  });
});
