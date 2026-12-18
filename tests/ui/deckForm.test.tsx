// The New deck and Edit deck modals: fields, colour pips, the key-card lookup and what gets saved.
import { createDeck, createMatch, createVersion, getDeck, listMatchesForDeck, listVersions } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { database, openApp, screen, setWindowWidth, waitFor } from './harness';

const scryfallJson = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

const guideOfSouls = {
  name: 'Guide of Souls',
  type_line: 'Creature — Human Cleric',
  mana_cost: '{W}',
  cmc: 1,
  colors: ['W'],
  color_identity: ['W'],
  keywords: [],
  oracle_text: '',
  legalities: { modern: 'legal' },
  image_uris: { small: 'https://img/guide-small.jpg', normal: 'https://img/guide.jpg', art_crop: 'https://img/guide-art.jpg' },
};

/** Scryfall stub: name suggestions for "gui…" and the fuzzy lookup of Guide of Souls. */
function mockScryfall() {
  // Suggestion lists float in the Screen's overlay layer, which positions them by measuring the field;
  // the RN jest mock never answers a measure, so give it a frame.
  const native = require('@react-native/jest-preset/jest/MockNativeMethods').default;
  native.measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 300, 44));
  (global.fetch as jest.Mock).mockImplementation(async (url: string | URL) => {
    const u = String(url);
    if (u.includes('/cards/autocomplete')) return scryfallJson({ data: u.includes('q=gui') || u.includes('q=Gui') ? ['Guide of Souls', 'Guide of the Forgotten'] : [] });
    if (u.includes('/cards/named')) return u.toLowerCase().includes('guide') ? scryfallJson(guideOfSouls) : new Response('{}', { status: 404 });
    return scryfallJson({ data: [], not_found: [] });
  });
}

const match: MatchInput = {
  version_id: 1,
  opponent_name: 'Alice',
  event: 'FNM',
  event_uid: 'e1',
  opponent_deck: 'Amulet Titan',
  game_wins: 2,
  game_losses: 0,
  game_draws: 0,
  play_draw: 'play',
  notes: '',
  game1_notes: '',
  game2_notes: '',
  game3_notes: '',
  sideboarded: '',
  played_at: '2026-12-05',
};

beforeEach(() => {
  setWindowWidth(390);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('New deck modal', () => {
  test('creates a deck with name, format, archetype and first version, then opens the deck page', async () => {
    const { user } = await openApp('/deck/new');
    await user.type(await screen.findByPlaceholderText('e.g. Boros Energy'), 'Boros Energy');
    await user.type(screen.getByPlaceholderText('Modern, Standard, Pioneer…'), 'Modern');
    await user.type(screen.getByPlaceholderText('Aggro, Control, Combo…'), 'Aggro');
    // First version: label and link.
    expect(screen.getByText('First version')).toBeOnTheScreen();
    expect(screen.getByText(/Saved as v1/)).toBeOnTheScreen();
    await user.type(screen.getByPlaceholderText(/Post-ban update/), 'RCQ list');
    await user.type(screen.getByPlaceholderText('https://moxfield.com/decks/…'), 'moxfield.com/decks/abc');
    await user.press(screen.getByRole('button', { name: 'Create deck' }));

    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    expect(await screen.findByText('Boros Energy')).toBeOnTheScreen();
    // The hero tag and the version list both name the new version.
    expect(screen.getAllByText('v1 · RCQ list').length).toBeGreaterThanOrEqual(1);

    const deck = await getDeck(database() as never, 1);
    expect(deck).toMatchObject({ name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', colors: '', key_card: '', key_card_image: '' });
    const versions = await listVersions(database() as never, 1);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ version_number: 1, minor_number: 0, label: 'RCQ list', moxfield_url: 'https://moxfield.com/decks/abc', decklist: '' });
  });

  test('the first version can be built from a pasted list and is stored as rows', async () => {
    const { user } = await openApp('/deck/new');
    await user.type(await screen.findByPlaceholderText('e.g. Boros Energy'), 'Burn');
    await user.press(screen.getByRole('button', { name: 'Paste a list instead' }));
    await user.type(screen.getByPlaceholderText(/4 Lightning Bolt/), '4 Lightning Bolt\n4 Monastery Swiftspear\n\n2 Smash to Smithereens');
    await user.press(screen.getByRole('button', { name: 'Use this list' }));
    // Rows for the main deck and the sideboard.
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Monastery Swiftspear')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Smash to Smithereens')).toBeOnTheScreen();
    // The total under the label and the amber warning both say the main deck is short.
    expect(screen.getAllByText('8 cards · 52 more for 60')).toHaveLength(2);
    await user.press(screen.getByRole('button', { name: 'Create deck' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    const versions = await listVersions(database() as never, 1);
    expect(versions[0].decklist).toBe('4 Lightning Bolt\n4 Monastery Swiftspear\n\nSideboard\n2 Smash to Smithereens');
  });

  test('refuses an empty name and a link that is not a URL', async () => {
    const { user } = await openApp('/deck/new');
    await screen.findByPlaceholderText('e.g. Boros Energy');
    await user.press(screen.getByRole('button', { name: 'Create deck' }));
    expect(await screen.findByText('Give the deck a name.')).toBeOnTheScreen();
    expect(screen).toHavePathname('/deck/new');
    expect(database().raw.prepare('SELECT COUNT(*) AS n FROM decks').get()).toEqual({ n: 0 });

    await user.type(screen.getByPlaceholderText('e.g. Boros Energy'), 'Burn');
    await user.type(screen.getByPlaceholderText('https://moxfield.com/decks/…'), 'not a link at all');
    await user.press(screen.getByRole('button', { name: 'Create deck' }));
    expect(await screen.findByText('That does not look like a link.')).toBeOnTheScreen();
    expect(database().raw.prepare('SELECT COUNT(*) AS n FROM decks').get()).toEqual({ n: 0 });
  });

  test('colour pips name the combination (W + R is Boros) and C stands alone', async () => {
    const { user } = await openApp('/deck/new');
    await screen.findByPlaceholderText('e.g. Boros Energy');
    expect(screen.getByText('Colour identity')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'White' }));
    expect(screen.getByText('Mono-white')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Red' }));
    expect(screen.getByText('Boros')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Blue' }));
    expect(screen.getByText('Jeskai')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Colourless' }));
    expect(screen.getByText('Colourless')).toBeOnTheScreen();
    expect(screen.queryByText('Jeskai')).toBeNull();
    // Tapping a colour again drops colourless and starts over.
    await user.press(screen.getByRole('button', { name: 'Green' }));
    expect(screen.getByText('Mono-green')).toBeOnTheScreen();

    await user.type(screen.getByPlaceholderText('e.g. Boros Energy'), 'Stompy');
    await user.press(screen.getByRole('button', { name: 'Create deck' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    expect((await getDeck(database() as never, 1))?.colors).toBe('G');
  });

  test('key card suggestions come from Scryfall and picking one fills in the art and the colour identity', async () => {
    mockScryfall();
    const { user } = await openApp('/deck/new');
    await user.type(await screen.findByPlaceholderText('e.g. Guide of Souls'), 'Gui', { skipBlur: true });
    const suggestion = await screen.findByText('Guide of Souls');
    expect(screen.getByText('Guide of the Forgotten')).toBeOnTheScreen();
    await user.press(suggestion);
    expect(screen.getByDisplayValue('Guide of Souls')).toBeOnTheScreen();
    // The fuzzy lookup (700 ms after the name settles) brings the art and the card's colours.
    expect(await screen.findByText('Art found on Scryfall.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Guide of Souls art')).toBeOnTheScreen();
    expect(screen.getByText('Mono-white')).toBeOnTheScreen();

    await user.type(screen.getByPlaceholderText('e.g. Boros Energy'), 'Boros Energy');
    await user.press(screen.getByRole('button', { name: 'Create deck' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    expect(await getDeck(database() as never, 1)).toMatchObject({ key_card: 'Guide of Souls', key_card_image: 'https://img/guide-art.jpg', colors: 'W' });
  });

  test('colours picked by hand are not overwritten by the key card', async () => {
    mockScryfall();
    const { user } = await openApp('/deck/new');
    await screen.findByPlaceholderText('e.g. Boros Energy');
    await user.press(screen.getByRole('button', { name: 'Red' }));
    await user.type(screen.getByPlaceholderText('e.g. Guide of Souls'), 'Guide of Souls');
    expect(await screen.findByText('Art found on Scryfall.')).toBeOnTheScreen();
    expect(screen.getByText('Mono-red')).toBeOnTheScreen();
    expect(screen.queryByText('Mono-white')).toBeNull();
  });

  test('an unknown key card says there is no art yet', async () => {
    mockScryfall();
    const { user } = await openApp('/deck/new');
    await user.type(await screen.findByPlaceholderText('e.g. Guide of Souls'), 'Nonexistent Card');
    expect(await screen.findByText('No art yet; check the name or your connection.')).toBeOnTheScreen();
  });
});

describe('Edit deck modal', () => {
  const seed = async (db: Parameters<typeof createDeck>[0]) => {
    await createDeck(db, { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: 'Testing', colors: 'RW', key_card: '', key_card_image: '' }, { label: 'RCQ list', moxfield_url: '', decklist: '4 Lightning Bolt', notes: '' });
    await createVersion(db, 1, { label: 'Tweak', moxfield_url: '', decklist: '4 Lightning Bolt\n1 Mountain', notes: '' }, { kind: 'minor' });
    await createMatch(db, 1, match);
  };

  test('starts with the deck filled in and saves changed fields, keeping versions and matches', async () => {
    const { user } = await openApp('/deck/1', seed);
    await screen.findByText('Boros Energy');
    await user.press(screen.getAllByLabelText('Edit deck')[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/1/edit'));
    const name = await screen.findByDisplayValue('Boros Energy');
    expect(screen.getByDisplayValue('Modern')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Aggro')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Testing')).toBeOnTheScreen();
    expect(screen.getByText('Boros')).toBeOnTheScreen();
    // The edit form has no first-version section.
    expect(screen.queryByText('First version')).toBeNull();

    await user.clear(name);
    await user.type(name, 'Boros Prowess');
    await user.clear(screen.getByDisplayValue('Aggro'));
    await user.type(screen.getByPlaceholderText('Aggro, Control, Combo…'), 'Tempo');
    await user.press(screen.getByRole('button', { name: 'Green' }));
    expect(screen.getByText('Naya')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Save changes' }));

    // Back on the deck page, which re-reads the deck.
    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    expect(await screen.findByText('Boros Prowess')).toBeOnTheScreen();
    expect(screen.getByText('Naya')).toBeOnTheScreen();
    expect(await getDeck(database() as never, 1)).toMatchObject({ name: 'Boros Prowess', format: 'Modern', archetype: 'Tempo', colors: 'WRG', notes: 'Testing' });
    expect(await listVersions(database() as never, 1)).toHaveLength(2);
    expect(await listMatchesForDeck(database() as never, 1)).toHaveLength(1);
  });

  test('refuses to save a deck without a name', async () => {
    const { user } = await openApp('/deck/1', seed);
    await screen.findByText('Boros Energy');
    await user.press(screen.getAllByLabelText('Edit deck')[0]);
    const name = await screen.findByDisplayValue('Boros Energy');
    await user.clear(name);
    await user.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Give the deck a name.')).toBeOnTheScreen();
    expect((await getDeck(database() as never, 1))?.name).toBe('Boros Energy');
  });

  test('a deck that already has a key card keeps its picture without a new lookup', async () => {
    (global.fetch as jest.Mock).mockClear();
    const { user } = await openApp('/deck/1', async (db) => {
      await createDeck(db, { name: 'Energy', format: 'Modern', archetype: '', notes: '', colors: 'RW', key_card: 'Guide of Souls', key_card_image: 'https://img/kept.jpg' });
    });
    await screen.findByText('Key card: Guide of Souls');
    await user.press(screen.getAllByLabelText('Edit deck')[0]);
    expect(await screen.findByDisplayValue('Guide of Souls')).toBeOnTheScreen();
    expect(screen.getByText('Art found on Scryfall.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Guide of Souls art')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1'));
    expect((await getDeck(database() as never, 1))?.key_card_image).toBe('https://img/kept.jpg');
    expect((global.fetch as jest.Mock).mock.calls.filter((c) => String(c[0]).includes('/cards/named'))).toHaveLength(0);
  });
});
