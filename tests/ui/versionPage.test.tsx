// The version page: list stats, the visual and text views, the export buttons and the sideboard guide.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createGuideEntry, createMatch, createVersion } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { openApp, screen, setWindowWidth, waitFor, within } from './harness';

/** Display preferences are kept in the device settings store; an in-memory one so a choice can be seen to persist. */
const mockSettings = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockSettings.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockSettings.set(key, value),
  deleteItemAsync: async (key: string) => void mockSettings.delete(key),
}));

type RawCard = Record<string, unknown>;
const card = (name: string, type_line: string, cmc: number, colors: string[], extra: RawCard = {}): RawCard => ({
  name,
  type_line,
  mana_cost: colors.map((c) => `{${c}}`).join(''),
  cmc,
  colors,
  color_identity: colors,
  keywords: [],
  oracle_text: '',
  legalities: { modern: 'legal', standard: 'not_legal' },
  image_uris: { small: `https://img/${name.replace(/\W+/g, '-')}-small.jpg`, normal: `https://img/${name.replace(/\W+/g, '-')}.jpg`, art_crop: '' },
  ...extra,
});

/** What Scryfall knows in these tests; anything else is "not looked up". */
const CARDS: RawCard[] = [
  card('Lightning Bolt', 'Instant', 1, ['R']),
  card('Mountain', 'Basic Land — Mountain', 0, [], { mana_cost: '' }),
  card('Guide of Souls', 'Creature — Human Cleric', 1, ['W']),
  card('Blood Moon', 'Enchantment', 3, ['R'], { mana_cost: '{2}{R}' }),
  card('Violent Outburst', 'Instant', 3, ['R', 'G'], { legalities: { modern: 'banned' } }),
  card('Lurrus of the Dream-Den', 'Legendary Creature — Cat Nightmare', 3, ['W', 'B'], { keywords: ['Companion', 'Lifelink'] }),
];

beforeAll(() => {
  (global.fetch as jest.Mock).mockImplementation(async (url: string | URL, init?: RequestInit) => {
    if (String(url).endsWith('/cards/collection')) {
      const { identifiers } = JSON.parse(String(init?.body)) as { identifiers: { name: string }[] };
      const wanted = identifiers.map((i) => i.name.toLowerCase());
      const data = CARDS.filter((c) => wanted.includes(String(c.name).toLowerCase()));
      return new Response(JSON.stringify({ data, not_found: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{"data":[]}', { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

const boros = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };
const LIST = '4 Lightning Bolt\n4 Guide of Souls\n20 Mountain\n\nSideboard\n2 Blood Moon';

function match(versionId: number, wins: number, losses: number, playedAt: string, opponentDeck: string, sideboarded = ''): MatchInput {
  return {
    version_id: versionId,
    opponent_name: 'Alice',
    event: 'FNM',
    event_uid: `fnm-${playedAt}`,
    opponent_deck: opponentDeck,
    game_wins: wins,
    game_losses: losses,
    game_draws: 0,
    play_draw: 'play',
    notes: '',
    game1_notes: '',
    game2_notes: '',
    game3_notes: '',
    sideboarded,
    played_at: playedAt,
  };
}

const seedWithList = async (db: SQLiteDatabase) => {
  await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: LIST, notes: 'Lean and fast' });
};

beforeEach(() => {
  setWindowWidth(390);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Version page details', () => {
  test('shows the created date, notes and the list stats with legality in the top card', async () => {
    await openApp('/deck/1/version/1', seedWithList);
    const today = new Date().toISOString().slice(0, 10);
    expect(await screen.findByText(`Created ${today}`)).toBeOnTheScreen();
    expect(screen.getByText('Lean and fast')).toBeOnTheScreen();
    expect(await screen.findByText('28 cards · average mana value 1.0')).toBeOnTheScreen();
    expect(await screen.findByText('Modern legal')).toBeOnTheScreen();
    expect(screen.getByText('Deck list · 28 + 2')).toBeOnTheScreen();
  });

  test('names banned and not-legal cards in the format', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n4 Violent Outburst\n\nSideboard\n1 Blood Moon', notes: '' });
    });
    expect(await screen.findByText('Not Modern legal: Violent Outburst (banned)')).toBeOnTheScreen();
  });

  test('says how many cards are not checked yet when Scryfall does not know them', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n4 Mystery Card\n2 Another Mystery', notes: '' });
    });
    expect(await screen.findByText('Modern legality: 2 cards not checked yet')).toBeOnTheScreen();
    expect(screen.getByText('10 cards · average mana value 1.0')).toBeOnTheScreen();
  });

  test('skips the legality line for a format Scryfall has no key for', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, { ...boros, format: 'Limited' }, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n20 Mountain', notes: '' });
    });
    expect(await screen.findByText('24 cards · average mana value 1.0')).toBeOnTheScreen();
    expect(screen.queryByText(/legal/)).toBeNull();
  });

  test('checks a companion in the sideboard against the main deck', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n4 Guide of Souls\n\nSideboard\n1 Lurrus of the Dream-Den', notes: '' });
    });
    expect(await screen.findByText('Lurrus of the Dream-Den can be your companion: every permanent card has mana value 2 or less.')).toBeOnTheScreen();
  });

  test('names the cards that break the companion rule', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n2 Blood Moon\n\nSideboard\n1 Lurrus of the Dream-Den', notes: '' });
    });
    expect(await screen.findByText("Lurrus of the Dream-Den can't be your companion: every permanent card has mana value 2 or less, but not Blood Moon.")).toBeOnTheScreen();
  });

  test('a version with neither a list nor a link gets the hint and no list tools', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: 'Empty', moxfield_url: '', decklist: '', notes: '' });
    });
    expect(await screen.findByText('No deck list yet. Edit the version to add one, or a link to it on a deck site.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Copy list' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registration sheet' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Visual' })).toBeNull();
    expect(screen.getByText('No matches logged with this version yet.')).toBeOnTheScreen();
  });

  test('a version with only a link shows the link button and no hint', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: 'https://www.moxfield.com/decks/abc', decklist: '', notes: '' });
    });
    expect(await screen.findByRole('button', { name: 'Open in Moxfield' })).toBeOnTheScreen();
    expect(screen.queryByText(/No deck list yet/)).toBeNull();
  });

  test('a version with a list and a link shows both the stats and the link', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: 'https://archidekt.com/decks/1', decklist: LIST, notes: '' });
    });
    expect(await screen.findByRole('button', { name: 'Open in Archidekt' })).toBeOnTheScreen();
    expect(await screen.findByText('28 cards · average mana value 1.0')).toBeOnTheScreen();
  });

  test('an unknown version says so instead of crashing', async () => {
    await openApp('/deck/1/version/42', seedWithList);
    expect(await screen.findByText('Version not found')).toBeOnTheScreen();
  });

  test('the edit button opens the edit version modal', async () => {
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await screen.findByText(/28 cards/);
    await user.press(screen.getAllByLabelText('Edit version')[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/edit'));
    expect(await screen.findByDisplayValue('RCQ list')).toBeOnTheScreen();
  });
});

describe('Version page visual view', () => {
  test('lays the main deck out in mana-value columns with lands apart and the sideboard below', async () => {
    await openApp('/deck/1/version/1', seedWithList);
    expect(await screen.findByLabelText('1: 8 cards')).toBeOnTheScreen();
    expect(screen.getByLabelText('Lands: 20 cards')).toBeOnTheScreen();
    expect(screen.getByText('Sideboard (2)')).toBeOnTheScreen();
    expect(screen.getByLabelText('3: 2 cards')).toBeOnTheScreen();
    // One tile per card, labelled with its count and name.
    expect(screen.getByLabelText('4 Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByLabelText('4 Guide of Souls')).toBeOnTheScreen();
    expect(screen.getByLabelText('20 Mountain')).toBeOnTheScreen();
    expect(screen.getByLabelText('2 Blood Moon')).toBeOnTheScreen();
    // With a picture and the names off, the count sits in a badge.
    expect(within(screen.getByLabelText('4 Lightning Bolt')).getByText('4')).toBeOnTheScreen();
    expect(within(screen.getByLabelText('4 Lightning Bolt')).queryByText('4 Lightning Bolt')).toBeNull();
  });

  test('cards Scryfall does not know go in a "Not looked up" column and always carry their name', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n3 Mystery Card', notes: '' });
    });
    expect(await screen.findByLabelText('Not looked up: 3 cards')).toBeOnTheScreen();
    expect(within(screen.getByLabelText('3 Mystery Card')).getByText('3 Mystery Card')).toBeOnTheScreen();
  });

  test('"Each copy separately" draws one tile per copy and "Card names" adds the name strip', async () => {
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await screen.findByLabelText('4 Lightning Bolt');
    const eachCopy = screen.getByRole('checkbox', { name: 'Each copy separately' });
    const names = screen.getByRole('checkbox', { name: 'Card names' });
    expect(eachCopy).not.toBeChecked();
    expect(names).not.toBeChecked();

    await user.press(eachCopy);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Each copy separately' })).toBeChecked());
    expect(screen.getByLabelText('Lightning Bolt (copy 1 of 4)')).toBeOnTheScreen();
    expect(screen.getByLabelText('Lightning Bolt (copy 4 of 4)')).toBeOnTheScreen();
    expect(screen.getByLabelText('Mountain (copy 20 of 20)')).toBeOnTheScreen();
    expect(screen.queryByLabelText('4 Lightning Bolt')).toBeNull();

    await user.press(names);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Card names' })).toBeChecked());
    // A copy tile with the strip shows the plain name.
    expect(within(screen.getByLabelText('Lightning Bolt (copy 1 of 4)')).getByText('Lightning Bolt')).toBeOnTheScreen();
    expect(mockSettings.get('pref:visual:each-copy')).toBe('1');
    expect(mockSettings.get('pref:visual:names')).toBe('1');
  });

  test('the two checkboxes are remembered on the device for the next list', async () => {
    // The previous test left both on; a fresh page starts with them on and a tile per copy with its name.
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await screen.findByLabelText('Lightning Bolt (copy 1 of 4)');
    expect(screen.getByRole('checkbox', { name: 'Each copy separately' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Card names' })).toBeChecked();
    await user.press(screen.getByRole('checkbox', { name: 'Each copy separately' }));
    await user.press(screen.getByRole('checkbox', { name: 'Card names' }));
    await waitFor(() => expect(screen.getByLabelText('4 Lightning Bolt')).toBeOnTheScreen());
    expect(mockSettings.get('pref:visual:each-copy')).toBe('0');
    expect(mockSettings.get('pref:visual:names')).toBe('0');
  });

  test('tapping a tile shows the card large with its type line, and Done closes it; no count controls here', async () => {
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await user.press(await screen.findByLabelText('4 Guide of Souls'));
    expect(await screen.findByText('Creature — Human Cleric')).toBeOnTheScreen();
    expect(screen.getAllByText('Guide of Souls').length).toBeGreaterThanOrEqual(1);
    // The tile's picture and the large one in the preview both carry the card's name.
    expect(screen.getAllByLabelText('Guide of Souls').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('button', { name: 'Remove one' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add one' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move one to sideboard' })).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('Creature — Human Cleric')).toBeNull());
  });

  test('a card without a picture says so in the preview', async () => {
    const { user } = await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '3 Mystery Card', notes: '' });
    });
    await user.press(await screen.findByLabelText('3 Mystery Card'));
    expect(await screen.findByText('No picture yet')).toBeOnTheScreen();
  });
});

describe('Version page text view and tools', () => {
  test('Text shows the plain list and Visual brings the columns back', async () => {
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await screen.findByLabelText('4 Lightning Bolt');
    await user.press(screen.getByRole('button', { name: 'Text' }));
    expect(await screen.findByText(LIST)).toBeOnTheScreen();
    expect(screen.queryByLabelText('4 Lightning Bolt')).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Visual' }));
    expect(await screen.findByLabelText('4 Lightning Bolt')).toBeOnTheScreen();
  });

  test('offers Copy list, Share .txt and Registration sheet for a list', async () => {
    await openApp('/deck/1/version/1', seedWithList);
    await screen.findByLabelText('4 Lightning Bolt');
    expect(screen.getByRole('button', { name: 'Copy list' })).toBeOnTheScreen();
    // Natively the .txt goes to the share sheet (the web app says "Download .txt").
    expect(screen.getByRole('button', { name: 'Share .txt' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Registration sheet' })).toBeOnTheScreen();
  });

  test('Registration sheet opens decklist.org with the main deck and sideboard filled in', async () => {
    const WebBrowser = require('expo-web-browser');
    const open = jest.spyOn(WebBrowser, 'openBrowserAsync').mockResolvedValue({ type: 'cancel' });
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await screen.findByLabelText('4 Lightning Bolt');
    await user.press(screen.getByRole('button', { name: 'Registration sheet' }));
    expect(open).toHaveBeenCalledTimes(1);
    const url = new URL(open.mock.calls[0][0] as string);
    expect(url.origin).toBe('https://www.decklist.org');
    expect(url.searchParams.get('deckmain')).toBe('4\tLightning Bolt\n4\tGuide of Souls\n20\tMountain');
    expect(url.searchParams.get('deckside')).toBe('2\tBlood Moon');
  });

  test('Copy list hands the plain list to the share sheet', async () => {
    const { Share } = require('react-native');
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    await screen.findByLabelText('4 Lightning Bolt');
    await user.press(screen.getByRole('button', { name: 'Copy list' }));
    expect(share).toHaveBeenCalledWith({ message: LIST, title: 'v1 · RCQ list' });
  });
});

describe('Version page record', () => {
  test('shows the record tiles and an analytics link once matches are logged', async () => {
    const { user } = await openApp('/deck/1/version/1', async (db) => {
      await seedWithList(db);
      await createMatch(db, 1, match(1, 2, 0, '2026-12-05', 'Amulet Titan'));
      await createMatch(db, 1, match(1, 1, 2, '2026-12-06', 'Amulet Titan'));
    });
    expect(await screen.findByText('Matches')).toBeOnTheScreen();
    expect(screen.getByText('1-1')).toBeOnTheScreen();
    expect(screen.getByText('3-2')).toBeOnTheScreen();
    expect(screen.queryByText('No matches logged with this version yet.')).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Analytics for this version' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/analytics'));
    expect(screen.getSearchParams().version).toBe('1');
  });
});

describe('Version page sideboard guide', () => {
  const seedGuide = async (db: SQLiteDatabase) => {
    await seedWithList(db);
    await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Guide of Souls', notes: 'Keep them off Titan' });
    await createGuideEntry(db, 1, { opponent_deck: 'Eldrazi Tron', cards_in: '', cards_out: '', notes: 'Race' });
    await createMatch(db, 1, match(1, 2, 0, '2026-12-05', 'Amulet Titan'));
    await createMatch(db, 1, match(1, 0, 2, '2026-12-06', 'jeskai control'));
    await createMatch(db, 1, match(1, 2, 1, '2026-12-07', 'Jeskai Control'));
    await createMatch(db, 1, match(1, 2, 1, '2026-12-08', 'Yawgmoth'));
  };

  test('lists each plan with its cards (or notes) and opens it on tap', async () => {
    const { user } = await openApp('/deck/1/version/1', seedGuide);
    expect(await screen.findByText('Sideboard guide')).toBeOnTheScreen();
    expect(screen.getByText('Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByText('+2 Blood Moon\n-2 Guide of Souls')).toBeOnTheScreen();
    expect(screen.getByText('Eldrazi Tron')).toBeOnTheScreen();
    expect(screen.getByText('Race')).toBeOnTheScreen();
    expect(screen.queryByText('No sideboard plans yet')).toBeNull();
    await user.press(screen.getByText('Amulet Titan'));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/guide/1'));
    expect(await screen.findByDisplayValue('Amulet Titan')).toBeOnTheScreen();
  });

  test('Add matchup opens a new plan for this version', async () => {
    const { user } = await openApp('/deck/1/version/1', seedWithList);
    expect(await screen.findByText('No sideboard plans yet')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add matchup' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/guide/new'));
    expect(await screen.findByPlaceholderText('e.g. Amulet Titan')).toBeOnTheScreen();
  });

  test('the copy button on a plan starts a new plan from it with the opponent deck left blank', async () => {
    const { user } = await openApp('/deck/1/version/1', seedGuide);
    await screen.findByText('Sideboard guide');
    await user.press(screen.getByLabelText('Duplicate plan for Amulet Titan'));
    await waitFor(() => expect(screen).toHavePathnameWithParams('/deck/1/version/1/guide/new?copyFrom=1'));
    expect(await screen.findByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Keep them off Titan')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('e.g. Amulet Titan').props.value).toBe('');
  });

  test('"Played without a plan" lists the decks faced that have no plan, with the record, and starts one on tap', async () => {
    const { user } = await openApp('/deck/1/version/1', seedGuide);
    expect(await screen.findByText('Played without a plan')).toBeOnTheScreen();
    // Jeskai Control twice (case differs, named after the newest match), Yawgmoth once; Amulet Titan has a plan.
    expect(screen.getByText('Jeskai Control')).toBeOnTheScreen();
    expect(screen.getByText('2 matches · 1-1')).toBeOnTheScreen();
    expect(screen.getByText('Yawgmoth')).toBeOnTheScreen();
    expect(screen.getByText('1 match · 1-0')).toBeOnTheScreen();
    await user.press(screen.getByText('Yawgmoth'));
    await waitFor(() => expect(screen).toHavePathnameWithParams('/deck/1/version/1/guide/new?opponentDeck=Yawgmoth'));
    expect(await screen.findByDisplayValue('Yawgmoth')).toBeOnTheScreen();
  });

  test('no "Played without a plan" block when every opponent deck has a plan', async () => {
    await openApp('/deck/1/version/1', async (db) => {
      await seedWithList(db);
      await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '', cards_out: '', notes: '' });
      await createMatch(db, 1, match(1, 2, 0, '2026-12-05', 'amulet titan'));
    });
    await screen.findByText('Sideboard guide');
    expect(screen.queryByText('Played without a plan')).toBeNull();
    expect(screen.getByText('No cards listed')).toBeOnTheScreen();
  });
});

describe('Version page on a wide screen', () => {
  test('shows the list and the guide side by side', async () => {
    setWindowWidth(1440);
    await openApp('/deck/1/version/1', seedWithList);
    expect(await screen.findByLabelText('4 Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByText('Sideboard guide')).toBeOnTheScreen();
    expect(screen.getByText('Deck History')).toBeOnTheScreen();
  });
});
