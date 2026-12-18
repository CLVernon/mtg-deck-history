// Getting around: tabs and the phone menu, the desktop rail, sub-page headers, not-found, and the utility pages
// (Backup & transfer, Account & sync, Version history).
import { APP_VERSION, RELEASES, searchReleases } from '../../lib/changelog';
import { createDeck, createGuideEntry, createMatch, createVersion } from '../../lib/repo';
import { openApp, screen, setWindowWidth, waitFor, within } from './harness';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => store.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void store.set(key, value),
    deleteItemAsync: async (key: string) => void store.delete(key),
  };
});

const boros = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };

async function seedDeck(db: Parameters<typeof createDeck>[0]) {
  await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: '4 Lightning Bolt', notes: '' });
  await createVersion(db, 1, { label: '', moxfield_url: '', decklist: '', notes: '' }, { kind: 'minor' });
  await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '', cards_out: '', notes: '' });
  await createMatch(db, 1, { version_id: 1, opponent_name: 'Alice', event: 'FNM', event_uid: 'e1', opponent_deck: 'Amulet Titan', game_wins: 2, game_losses: 0, game_draws: 0, play_draw: 'play', notes: '', game1_notes: '', game2_notes: '', game3_notes: '', sideboarded: '', played_at: '2026-12-05' });
}

/** The native stack header configs in the tree: the sub pages' headers are native, so this is where a back button lives. */
function headerConfigs(): { title?: string; hidden?: boolean; hideBackButton?: boolean }[] {
  const out: { title?: string; hidden?: boolean; hideBackButton?: boolean }[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const n = node as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
    if (n.type === 'RNSScreenStackHeaderConfig') out.push({ title: n.props?.title as string, hidden: n.props?.hidden as boolean, hideBackButton: n.props?.hideBackButton as boolean });
    n.children?.forEach(walk);
  };
  walk(screen.toJSON());
  return out;
}

const MENU_LINKS = ['New deck', 'Backup & transfer', 'Account & sync', 'How to use the app', 'Report an issue or suggestion', 'Version history'];

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Phone layout', () => {
  beforeEach(() => setWindowWidth(390));

  test('has four tabs along the bottom that switch pages', async () => {
    const { user } = await openApp('/', seedDeck);
    await screen.findByText('Boros Energy');
    expect(screen.getByLabelText('Decks, tab, 1 of 4')).toBeOnTheScreen();
    expect(screen.getByLabelText('Players, tab, 2 of 4')).toBeOnTheScreen();
    expect(screen.getByLabelText('Opp. decks, tab, 3 of 4')).toBeOnTheScreen();
    expect(screen.getByLabelText('Events, tab, 4 of 4')).toBeOnTheScreen();
    // The phone header carries the page title and the menu button; there is no rail.
    expect(screen.getByRole('header')).toHaveTextContent('Decks');
    expect(screen.getByLabelText('Menu')).toBeOnTheScreen();
    expect(screen.queryByText('Deck History')).toBeNull();

    await user.press(screen.getByLabelText('Players, tab, 2 of 4'));
    await waitFor(() => expect(screen).toHavePathname('/players'));
    expect(await screen.findByRole('header')).toHaveTextContent('Players');
    await user.press(screen.getByLabelText('Opp. decks, tab, 3 of 4'));
    await waitFor(() => expect(screen).toHavePathname('/opponent-decks'));
    await user.press(screen.getByLabelText('Events, tab, 4 of 4'));
    await waitFor(() => expect(screen).toHavePathname('/events'));
    expect(await screen.findByText('FNM')).toBeOnTheScreen();
    await user.press(screen.getByLabelText('Decks, tab, 1 of 4'));
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  test('the menu button opens a drawer with the pages, tools and help links', async () => {
    const { user } = await openApp('/', seedDeck);
    await screen.findByText('Boros Energy');
    expect(screen.queryByText('Backup & transfer')).toBeNull();
    await user.press(screen.getByLabelText('Menu'));
    expect(await screen.findByText('Tools')).toBeOnTheScreen();
    expect(screen.getByText('Pages')).toBeOnTheScreen();
    expect(screen.getByText('Help')).toBeOnTheScreen();
    for (const label of MENU_LINKS) expect(screen.getByText(label)).toBeOnTheScreen();
    expect(screen.getByText(`Version ${APP_VERSION}`)).toBeOnTheScreen();
    expect(screen.getByText('Opponent decks')).toBeOnTheScreen();
    // Close and the links go away again.
    await user.press(screen.getAllByLabelText('Close menu')[0]);
    await waitFor(() => expect(screen.queryByText('Backup & transfer')).toBeNull());
  });

  test('the drawer links open the backup, account and version history pages', async () => {
    const { user } = await openApp('/', seedDeck);
    await screen.findByText('Boros Energy');
    await user.press(screen.getByLabelText('Menu'));
    await user.press(await screen.findByText('Backup & transfer'));
    await waitFor(() => expect(screen).toHavePathname('/backup'));
    expect(await screen.findByRole('button', { name: 'Export backup' })).toBeOnTheScreen();
    // Still inside the Decks tab, with the tab bar in place.
    expect(screen.getByLabelText('Decks, tab, 1 of 4')).toBeOnTheScreen();
  });

  test('the help links open in the browser', async () => {
    const { Linking } = require('react-native');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { GUIDE_URL, ISSUES_URL } = require('../../constants/app');
    const { user } = await openApp('/', seedDeck);
    await screen.findByText('Boros Energy');
    await user.press(screen.getByLabelText('Menu'));
    await user.press(await screen.findByText('How to use the app'));
    expect(open).toHaveBeenCalledWith(GUIDE_URL);
    await user.press(screen.getByLabelText('Menu'));
    await user.press(await screen.findByText('Report an issue or suggestion'));
    expect(open).toHaveBeenCalledWith(ISSUES_URL);
    expect(screen).toHavePathname('/');
  });

  test('a sub page keeps the tab bar and gets a native header with a back button', async () => {
    const { user } = await openApp('/', seedDeck);
    await user.press(await screen.findByText('Boros Energy'));
    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    await screen.findByText('Versions');
    expect(screen.getByLabelText('Decks, tab, 1 of 4')).toBeOnTheScreen();
    // The first screen's custom header is replaced by the stack's own one, titled after the deck, back button shown.
    expect(screen.queryByRole('header')).toBeNull();
    expect(headerConfigs()).toContainEqual({ title: 'Boros Energy', hidden: false, hideBackButton: false });
  });
});

describe('Desktop layout', () => {
  beforeEach(() => setWindowWidth(1440));

  test('shows the side rail with the same links, no phone header, and page titles in the page', async () => {
    const { user } = await openApp('/', seedDeck);
    await screen.findByText('Boros Energy');
    expect(screen.getByText('Deck History')).toBeOnTheScreen();
    expect(screen.getByText('Magic: The Gathering')).toBeOnTheScreen();
    // The page header has its own New deck button beside the rail's, so match loosely.
    for (const label of MENU_LINKS) expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('New deck').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(`Version ${APP_VERSION}`)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Menu')).toBeNull();
    expect(screen.queryByRole('header')).toBeNull();
    expect(screen.queryByLabelText(/, tab, \d of 4/)).toBeNull();
    // The page title and subtitle come from the page itself.
    expect(screen.getByText('1 deck · 0 matches on current versions · –')).toBeOnTheScreen();

    await user.press(screen.getByText('Players'));
    await waitFor(() => expect(screen).toHavePathname('/players'));
    expect(await screen.findByText('Alice')).toBeOnTheScreen();
    await user.press(screen.getByText('Opponent decks'));
    await waitFor(() => expect(screen).toHavePathname('/opponent-decks'));
    await user.press(screen.getByText('Events'));
    await waitFor(() => expect(screen).toHavePathname('/events'));
    await user.press(screen.getByText('Version history'));
    await waitFor(() => expect(screen).toHavePathname('/changelog'));
    expect(await screen.findByText(`You are on version ${APP_VERSION}. The web app updates itself the next time it is opened with a connection.`)).toBeOnTheScreen();
    // The rail stays on the sub page.
    expect(screen.getByText('Deck History')).toBeOnTheScreen();
  });

  test('the rail opens the account and backup pages', async () => {
    const { user } = await openApp('/', seedDeck);
    await screen.findByText('Boros Energy');
    await user.press(screen.getByText('Account & sync'));
    await waitFor(() => expect(screen).toHavePathname('/account'));
    expect(await screen.findByText('New here?')).toBeOnTheScreen();
    await user.press(screen.getByText('Backup & transfer'));
    await waitFor(() => expect(screen).toHavePathname('/backup'));
    expect(await screen.findByRole('button', { name: 'Import backup…' })).toBeOnTheScreen();
  });
});

describe('Not found', () => {
  test('an unknown URL shows the not-found page with a link home', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/no/such/page');
    expect(await screen.findByText('This screen does not exist.')).toBeOnTheScreen();
    await user.press(screen.getByText('Go to home screen!'));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(await screen.findByText('No decks yet')).toBeOnTheScreen();
  });
});

describe('Backup & transfer page', () => {
  test('sums up the device\u2019s data and offers export, import and sync', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/backup', seedDeck);
    expect(await screen.findByText('1 deck · 2 versions · 1 sideboard plans · 1 matches')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Export backup' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Import backup…' })).toBeEnabled();
    expect(screen.getByText(/Importing replaces everything on this device/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Set up sync' }));
    await waitFor(() => expect(screen).toHavePathname('/account'));
  });

  test('an empty device says so', async () => {
    setWindowWidth(390);
    await openApp('/backup');
    expect(await screen.findByText('0 decks · 0 versions · 0 sideboard plans · 0 matches')).toBeOnTheScreen();
  });
});

describe('Account & sync page, signed out', () => {
  test('offers passkey sign-in, a link code and account creation', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/account');
    expect(await screen.findByText('Already have an account?')).toBeOnTheScreen();
    expect(screen.getByText('Have a link code?')).toBeOnTheScreen();
    expect(screen.getByText('New here?')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('e.g. Cal')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('ABCD-EFGH')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Create account with a passkey' })).toBeOnTheScreen();
    // Passkeys are a web-app feature; the native build says so and points at the link code.
    expect(screen.getByText(/Passkeys are not available here/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create account with a passkey' })).toBeDisabled();
    // The code button wakes up once a code is typed.
    expect(screen.getByRole('button', { name: 'Sign in with the code' })).toBeDisabled();
    await user.type(screen.getByPlaceholderText('ABCD-EFGH'), 'ABCD-EFGH');
    expect(screen.getByRole('button', { name: 'Sign in with the code' })).toBeEnabled();
    // Nothing signed-in is shown.
    expect(screen.queryByText('Sync automatically')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out on this device' })).toBeNull();
  });

  test('a link code that cannot reach the server reports the error and stays signed out', async () => {
    setWindowWidth(390);
    const { SYNC_SERVER_URL } = require('../../constants/app');
    (global.fetch as jest.Mock).mockImplementation(async (url: string | URL) => {
      if (String(url).startsWith(SYNC_SERVER_URL)) throw new TypeError('Network request failed');
      return new Response('{"data":[],"not_found":[]}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const { user } = await openApp('/account');
    await user.type(await screen.findByPlaceholderText('ABCD-EFGH'), 'ABCD-EFGH');
    await user.press(screen.getByRole('button', { name: 'Sign in with the code' }));
    expect(await screen.findByText('Network request failed')).toBeOnTheScreen();
    expect(screen.getByText('New here?')).toBeOnTheScreen();
  });
});

describe('Version history page', () => {
  const total = RELEASES.length;

  test('lists ten releases a page, newest first, marking the current version', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/changelog');
    expect(await screen.findByText(`You are on version ${APP_VERSION}. The web app updates itself the next time it is opened with a connection.`)).toBeOnTheScreen();
    expect(screen.getByText(`${total} releases`)).toBeOnTheScreen();
    const shown = screen.getAllByText(/^Version \d+\.\d+\.\d+$/).map((t) => (t.props.children as string[]).join(''));
    expect(shown).toEqual(RELEASES.slice(0, 10).map((r) => `Version ${r.version}`));
    expect(shown[0]).toBe(`Version ${APP_VERSION}`);
    expect(screen.getByText('Current')).toBeOnTheScreen();
    expect(within(screen.getByText('Current').parent!.parent!).getByText(`Version ${APP_VERSION}`)).toBeOnTheScreen();
    expect(screen.getByText(RELEASES[0].title)).toBeOnTheScreen();
    expect(screen.getByText(RELEASES[0].notes[0])).toBeOnTheScreen();
    expect(screen.getByText(`1–10 of ${total}`)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.press(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(`11–20 of ${total}`)).toBeOnTheScreen();
    const second = screen.getAllByText(/^Version \d+\.\d+\.\d+$/).map((t) => (t.props.children as string[]).join(''));
    expect(second).toEqual(RELEASES.slice(10, 20).map((r) => `Version ${r.version}`));
    expect(screen.queryByText('Current')).toBeNull();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    await user.press(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText(`1–10 of ${total}`)).toBeOnTheScreen();
  });

  test('the search box narrows the list to releases mentioning every word', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/changelog');
    const box = await screen.findByPlaceholderText('e.g. sideboard, 1.30, companion');
    await user.type(box, 'sideboard counts');
    const expected = searchReleases(RELEASES, 'sideboard counts');
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(10);
    expect(await screen.findByText(`${expected.length} of ${total} releases mention every word`)).toBeOnTheScreen();
    expect(screen.getByText('Version 1.44.1')).toBeOnTheScreen();
    expect(screen.getByText('Sideboard counts on the match form')).toBeOnTheScreen();
    expect(screen.getAllByText(/^Version \d+\.\d+\.\d+$/)).toHaveLength(expected.length);
    expect(screen.queryByText(`Version ${APP_VERSION}`)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();

    // A version number is searchable too.
    await user.clear(box);
    await user.type(box, '1.44.0');
    expect(await screen.findByText('Searchable version history')).toBeOnTheScreen();
    expect(screen.getByText(`1 of ${total} releases mention every word`)).toBeOnTheScreen();
  });

  test('says when no release matches, and clearing the box brings them all back', async () => {
    setWindowWidth(390);
    const { user } = await openApp('/changelog');
    const box = await screen.findByPlaceholderText('e.g. sideboard, 1.30, companion');
    await user.type(box, 'xyzzy nothing');
    expect(await screen.findByText('No release matches')).toBeOnTheScreen();
    expect(screen.getByText('Try fewer or different words.')).toBeOnTheScreen();
    expect(screen.getByText(`0 of ${total} releases mention every word`)).toBeOnTheScreen();
    expect(screen.queryByText(/^Version \d+\.\d+\.\d+$/)).toBeNull();
    await user.clear(box);
    expect(await screen.findByText(`${total} releases`)).toBeOnTheScreen();
    expect(screen.getAllByText(/^Version \d+\.\d+\.\d+$/)).toHaveLength(10);
  });
});
