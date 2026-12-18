// The deck page: banner, tiles, recent form, versions, recent events and the paged match history.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createGuideEntry, createMatch, createVersion } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { openApp, screen, setWindowWidth, waitFor, within } from './harness';

const boros = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: 'Testing the energy build', colors: 'RW', key_card: '', key_card_image: '' };
const list = '4 Lightning Bolt\n20 Mountain';

function match(versionId: number, wins: number, losses: number, playedAt: string, event: string, eventUid: string, extra: Partial<MatchInput> = {}): MatchInput {
  return {
    version_id: versionId,
    opponent_name: 'Alice',
    event,
    event_uid: eventUid,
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

/**
 * Boros Energy: v1 "RCQ list" (1-2 at three November FNMs, one plan) and
 * v2 "Post-ban" (5-3-1 over nine matches at six December events). Twelve
 * matches in all, so the history needs two pages.
 */
async function seedDeck(db: SQLiteDatabase) {
  const deckId = await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: list, notes: '' });
  await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt', notes: '' });
  const v2 = await createVersion(db, deckId, { label: 'Post-ban', moxfield_url: '', decklist: list, notes: '' }, { kind: 'major' });
  // v1: W, L, L
  await createMatch(db, deckId, match(1, 2, 0, '2026-11-06', 'FNM', 'fnm-1106'));
  await createMatch(db, deckId, match(1, 0, 2, '2026-11-13', 'FNM', 'fnm-1113'));
  await createMatch(db, deckId, match(1, 1, 2, '2026-11-20', 'FNM', 'fnm-1120'));
  // v2: RCQ W W L · FNM W · Modern Challenge L W · League W · FNM L · Casual D
  await createMatch(db, deckId, match(v2, 2, 0, '2026-12-05', 'RCQ', 'rcq'));
  await createMatch(db, deckId, match(v2, 2, 1, '2026-12-05', 'RCQ', 'rcq'));
  await createMatch(db, deckId, match(v2, 1, 2, '2026-12-05', 'RCQ', 'rcq'));
  await createMatch(db, deckId, match(v2, 2, 0, '2026-12-06', 'FNM', 'fnm-1206', { opponent_deck: 'Eldrazi Tron' }));
  await createMatch(db, deckId, match(v2, 0, 2, '2026-12-07', 'Modern Challenge', 'mc'));
  await createMatch(db, deckId, match(v2, 2, 1, '2026-12-07', 'Modern Challenge', 'mc'));
  await createMatch(db, deckId, match(v2, 2, 0, '2026-12-08', 'League', 'league'));
  await createMatch(db, deckId, match(v2, 1, 2, '2026-12-12', 'FNM', 'fnm-1212'));
  await createMatch(db, deckId, match(v2, 1, 1, '2026-12-13', 'Casual', 'casual', { game_draws: 1 }));
  return { deckId, v2 };
}

beforeEach(() => {
  setWindowWidth(390);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Deck page banner', () => {
  test('names the deck, its tags, the current version and the record with it, plus the all-time footnote', async () => {
    await openApp('/deck/1', seedDeck);
    expect(await screen.findByText('Boros Energy')).toBeOnTheScreen();
    expect(screen.getByText('Modern')).toBeOnTheScreen();
    expect(screen.getByText('Aggro')).toBeOnTheScreen();
    expect(screen.getByText('Boros')).toBeOnTheScreen();
    expect(screen.getByText('Testing the energy build')).toBeOnTheScreen();
    expect(screen.getAllByText('v2 · Post-ban').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('5-3-1 · 9 matches with v2')).toBeOnTheScreen();
    // The banner rate and the current-version tile both say 63%.
    expect(screen.getAllByText('63%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('All versions: 6-5-1 · 55% over 12 matches')).toBeOnTheScreen();
  });

  test('a deck with no matches yet says so and has Analytics disabled', async () => {
    await openApp('/deck/1', async (db) => {
      await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: list, notes: '' });
    });
    expect(await screen.findByText('No matches with v1 yet')).toBeOnTheScreen();
    expect(screen.getByText('–')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Analytics' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Log match' })).toBeEnabled();
    expect(screen.getByText('No matches logged yet.')).toBeOnTheScreen();
    expect(screen.queryByText('Recent form')).toBeNull();
    expect(screen.queryByText('Search & filter')).toBeNull();
  });

  test('Log match opens the match form and Analytics opens the analytics page for the current version', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Boros Energy');
    await user.press(screen.getByRole('button', { name: 'Log match' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/match/new'));
  });

  test('the hero Analytics button goes to the analytics page limited to the current version', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Boros Energy');
    await user.press(screen.getAllByRole('button', { name: 'Analytics' })[0]);
    await waitFor(() => expect(screen).toHavePathnameWithParams('/deck/1/analytics?version=2'));
  });
});

describe('Deck page stats', () => {
  test('shows current-version and all-time tiles and the recent form', async () => {
    await openApp('/deck/1', seedDeck);
    expect(await screen.findByText('Current version · v2')).toBeOnTheScreen();
    expect(screen.getByText('All versions')).toBeOnTheScreen();
    // Two sets of four tiles.
    expect(screen.getAllByText('Matches')).toHaveLength(2);
    expect(screen.getAllByText('Match win rate')).toHaveLength(2);
    expect(screen.getAllByText('Games')).toHaveLength(2);
    expect(screen.getAllByText('Game win rate')).toHaveLength(2);
    expect(screen.getByText('5-3-1')).toBeOnTheScreen(); // current version matches
    expect(screen.getByText('6-5-1')).toBeOnTheScreen(); // all versions
    expect(screen.getByText('12')).toBeOnTheScreen();
    expect(screen.getByText('13-9-1')).toBeOnTheScreen(); // games with v2
    expect(screen.getByText('16-13-1')).toBeOnTheScreen(); // games all time
    // Recent form: the last ten matches as dots.
    expect(screen.getByText('Recent form')).toBeOnTheScreen();
    expect(screen.getByText('Last 10 matches, oldest to newest')).toBeOnTheScreen();
    expect(screen.getAllByLabelText('Win')).toHaveLength(5);
    expect(screen.getAllByLabelText('Loss')).toHaveLength(4);
    expect(screen.getAllByLabelText('Draw')).toHaveLength(1);
  });

  test('a deck with one version has no all-time tiles', async () => {
    await openApp('/deck/1', async (db) => {
      const id = await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '', notes: '' });
      await createMatch(db, id, match(1, 2, 0, '2026-12-05', 'FNM', 'f'));
    });
    expect(await screen.findByText('Current version · v1')).toBeOnTheScreen();
    expect(screen.queryByText('All versions')).toBeNull();
    expect(screen.getByText('Last match')).toBeOnTheScreen();
  });
});

describe('Deck page versions', () => {
  test('lists every version newest first with matches, plans and date, marking the current one', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Versions');
    const today = new Date().toISOString().slice(0, 10);
    expect(screen.getByText(`9 matches · 0 sideboard plans · ${today}`)).toBeOnTheScreen();
    expect(screen.getByText(`3 matches · 1 sideboard plan · ${today}`)).toBeOnTheScreen();
    expect(screen.getByText('Current')).toBeOnTheScreen();
    const titles = screen.getAllByText(/^v[12] · /).map((n) => n.props.children);
    expect(titles[titles.length - 2]).toBe('v2 · Post-ban');
    expect(titles[titles.length - 1]).toBe('v1 · RCQ list');
    await user.press(screen.getByText('v1 · RCQ list'));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1'));
  });

  test('New version opens the version form, not a version page', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Versions');
    await user.press(screen.getByRole('button', { name: 'New version' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/new'));
    expect(await screen.findByRole('button', { name: 'Create version' })).toBeOnTheScreen();
    expect(screen.queryByText('Version not found')).toBeNull();
  });

  test('a deck without a version asks for version 1 and cannot log matches yet', async () => {
    const { user } = await openApp('/deck/1', async (db) => {
      await createDeck(db, boros);
    });
    expect(await screen.findByText('Create the first version')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Log match' })).toBeDisabled();
    await user.press(screen.getByRole('button', { name: 'Add version 1' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/new'));
  });
});

describe('Deck page recent events', () => {
  test('shows the last five events with the version played and the record at each, newest first', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    expect(await screen.findByText('Recent events')).toBeOnTheScreen();
    expect(screen.getByText('13 Dec 2026 · v2')).toBeOnTheScreen(); // Casual
    expect(screen.getByText('12 Dec 2026 · v2')).toBeOnTheScreen(); // FNM
    expect(screen.getByText('8 Dec 2026 · v2')).toBeOnTheScreen(); // League
    expect(screen.getByText('7 Dec 2026 · v2')).toBeOnTheScreen(); // Modern Challenge
    expect(screen.getByText('6 Dec 2026 · v2')).toBeOnTheScreen(); // FNM
    // The sixth (RCQ on 5 Dec) and the November FNMs are left out.
    expect(screen.queryByText('5 Dec 2026 · v2')).toBeNull();
    expect(screen.queryByText('RCQ')).toBeNull();
    expect(screen.getByText('0-0-1')).toBeOnTheScreen();
    expect(screen.getByText('Casual')).toBeOnTheScreen();
    expect(screen.getByText('Modern Challenge')).toBeOnTheScreen();
    await user.press(screen.getByText('League'));
    await waitFor(() => expect(screen).toHavePathname('/event/league'));
  });

  test('All events goes to the Events tab', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Recent events');
    await user.press(screen.getByRole('button', { name: 'All events' }));
    await waitFor(() => expect(screen).toHavePathname('/events'));
  });
});

describe('Deck page match history', () => {
  test('pages the history ten at a time, newest first, and each row opens its match', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    expect(await screen.findByText('Match history')).toBeOnTheScreen();
    expect(screen.getByText('1–10 of 12')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    // Ten rows on the first page: the newest match (Casual, 13 Dec) is there, the oldest two are not.
    expect(screen.getByText('2026-12-13')).toBeOnTheScreen();
    expect(screen.queryByText('2026-11-06')).toBeNull();
    expect(screen.getAllByText(/^vs Amulet Titan$|^vs Eldrazi Tron$/)).toHaveLength(10);
    await user.press(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('11–12 of 12')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText('2026-11-06')).toBeOnTheScreen();
    expect(screen.getByText('2026-11-13')).toBeOnTheScreen();
    expect(screen.getAllByText('vs Amulet Titan')).toHaveLength(2);
    // Rows carry the opponent, event, version and play/draw.
    expect(screen.getAllByText('Alice · FNM · v1 RCQ list · on the play')).toHaveLength(2);
    await user.press(screen.getByText('2026-11-06'));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/match/1'));
  });

  test('Search & filter opens the deck\u2019s match search', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Match history');
    await user.press(screen.getByRole('button', { name: 'Search & filter' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/matches'));
  });

  test('the Analytics link by the current-version tiles opens analytics for that version', async () => {
    const { user } = await openApp('/deck/1', seedDeck);
    await screen.findByText('Current version · v2');
    const buttons = screen.getAllByRole('button', { name: 'Analytics' });
    await user.press(buttons[buttons.length - 1]);
    await waitFor(() => expect(screen).toHavePathnameWithParams('/deck/1/analytics?version=2'));
  });
});

describe('Deck page on a wide screen', () => {
  test('keeps the same content with the side rail', async () => {
    setWindowWidth(1440);
    await openApp('/deck/1', seedDeck);
    expect(await screen.findByText('Boros Energy')).toBeOnTheScreen();
    expect(screen.getByText('Recent events')).toBeOnTheScreen();
    expect(screen.getByText('Versions')).toBeOnTheScreen();
    expect(screen.getByText('1–10 of 12')).toBeOnTheScreen();
    expect(screen.getByText('Deck History')).toBeOnTheScreen();
    expect(within(screen.getByText('Boros Energy').parent!.parent!).getByLabelText('Boros')).toBeOnTheScreen();
  });
});

describe('Deck page for an unknown deck', () => {
  test('says the deck was not found', async () => {
    await openApp('/deck/99');
    expect(await screen.findByText('Deck not found')).toBeOnTheScreen();
  });
});
