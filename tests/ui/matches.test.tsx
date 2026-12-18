// A deck's match history: the paged list on the deck page, the Search &
// filter page (/deck/[id]/matches) and opening a match from a row.
// README: "Looking at your results" (deck page) and "Tap any match later to edit or delete it".
import type { SQLiteDatabase } from 'expo-sqlite';

import { createVersion } from '../../lib/repo';
import type { MatchInput } from '../../lib/types';
import { openApp, screen, within } from './harness';
import { outcome, seedDeck, seedMatch, VERSION } from './resultsSeed';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const selected = (name: string | RegExp) => screen.getByRole('button', { name, selected: true });

/** The pressable match row that contains an element. */
function rowOf(el: ReturnType<typeof screen.getByText>) {
  let node: typeof el | null = el;
  while (node && node.props.accessibilityRole !== 'button') node = node.parent;
  if (!node) throw new Error('not inside a row');
  return node;
}

/** Twelve matches over two versions: enough for two pages and every filter. */
async function seedHistory(db: SQLiteDatabase) {
  const id = await seedDeck(db);
  await createVersion(db, id, { ...VERSION, label: 'Post-ban' });
  const m = (input: Partial<MatchInput>) => seedMatch(db, id, input);
  await m({ version_id: 1, opponent_name: 'Alice', opponent_deck: 'Amulet Titan', event: 'FNM', event_uid: 'fnm-1', play_draw: 'play', notes: 'Moon wins', played_at: '2026-12-01', ...outcome('W') });
  await m({ version_id: 1, opponent_name: 'Bob', opponent_deck: 'Tron', event: 'FNM', event_uid: 'fnm-1', play_draw: 'draw', played_at: '2026-12-02', ...outcome('L') });
  await m({ version_id: 2, opponent_name: 'Alice', opponent_deck: 'Tron', event: 'RCQ', event_uid: 'rcq-1', play_draw: 'play', sideboarded: '+2 Blood Moon\n-2 Thoughtseize', game_wins: 2, game_losses: 1, played_at: '2026-12-03' });
  await m({ version_id: 2, opponent_name: 'Cy', opponent_deck: 'Burn', event: 'RCQ', event_uid: 'rcq-1', played_at: '2026-12-04', ...outcome('D') });
  for (let i = 5; i <= 12; i++) {
    await m({ version_id: 2, opponent_name: 'Dan', opponent_deck: 'Burn', event: 'League', event_uid: 'league-1', played_at: `2026-12-${String(i).padStart(2, '0')}`, ...outcume(i) });
  }
}

/** Matches 5..12 are wins except the eighth, a loss, so the record has every outcome in it. */
function outcume(i: number) {
  return outcome(i === 8 ? 'L' : 'W');
}

describe('deck page match history', () => {
  test('shows ten matches a page, newest first, with result, opponent, deck, event, version and games', async () => {
    const { user } = await openApp('/deck/1', seedHistory);
    expect(await screen.findByText('Match history')).toBeOnTheScreen();
    expect(screen.getByText('1–10 of 12')).toBeOnTheScreen();
    expect(button('Previous')).toBeDisabled();
    expect(button('Next')).not.toBeDisabled();
    // The newest match is on the first page, the oldest two are not.
    expect(screen.getByText('2026-12-12')).toBeOnTheScreen();
    expect(screen.getByText('2026-12-03')).toBeOnTheScreen();
    expect(screen.queryByText('2026-12-02')).toBeNull();
    expect(screen.queryByText('vs Amulet Titan')).toBeNull();
    expect(screen.getAllByText('vs Burn')).toHaveLength(9);
    expect(screen.getByText('Alice · RCQ · v2 Post-ban · on the play')).toBeOnTheScreen();
    expect(screen.getByText('2-1')).toBeOnTheScreen();

    await user.press(button('Next'));
    expect(screen.getByText('11–12 of 12')).toBeOnTheScreen();
    expect(button('Next')).toBeDisabled();
    expect(screen.queryByText('2026-12-12')).toBeNull();
    const row = rowOf(screen.getByText('vs Amulet Titan'));
    expect(within(row).getByText('Alice · FNM · v1 · on the play')).toBeOnTheScreen();
    expect(within(row).getByText('2026-12-01')).toBeOnTheScreen();
    expect(within(row).getByText('Win')).toBeOnTheScreen();
    expect(within(row).getByText('2-0')).toBeOnTheScreen();
    const loss = rowOf(screen.getByText('vs Tron'));
    expect(within(loss).getByText('Bob · FNM · v1 · on the draw')).toBeOnTheScreen();
    expect(within(loss).getByText('Loss')).toBeOnTheScreen();
    expect(within(loss).getByText('0-2')).toBeOnTheScreen();

    await user.press(button('Previous'));
    expect(screen.getByText('1–10 of 12')).toBeOnTheScreen();
  });

  test('tapping a match opens it for editing', async () => {
    const { user } = await openApp('/deck/1', seedHistory);
    await user.press(await screen.findByText('Alice · RCQ · v2 Post-ban · on the play'));
    expect(await screen.findByText('Save changes')).toBeOnTheScreen();
    expect(screen).toHavePathname('/deck/1/match/3');
    expect(screen.getByDisplayValue('Alice')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Tron')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('RCQ')).toBeOnTheScreen();
    expect(screen.getByLabelText('Wins: 2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Losses: 1')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Thoughtseize')).toBeOnTheScreen();
    expect(screen.getByText('2 in, 2 out')).toBeOnTheScreen();
    expect(screen.getByText('2026-12-03')).toBeOnTheScreen();
    expect(button('Delete match')).toBeOnTheScreen();
  });

  test('a deck without matches says so and offers no Search & filter', async () => {
    await openApp('/deck/1', async (db) => {
      await seedDeck(db);
    });
    expect(await screen.findByText('No matches logged yet.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Search & filter' })).toBeNull();
  });
});

describe('search & filter', () => {
  test('Search & filter opens the matches page, which starts with every match and its record', async () => {
    const { user } = await openApp('/deck/1', seedHistory);
    await user.press(await screen.findByRole('button', { name: 'Search & filter' }));
    expect(screen).toHavePathname('/deck/1/matches');
    expect(await screen.findByText('12 matches · 9-2-1')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    // Every match is listed, no paging here.
    expect(screen.getAllByText(/^vs /)).toHaveLength(12);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    // Filter rows: version, result, game 1, event and opponent deck chips.
    // Version and Result both start on All.
    expect(screen.getAllByRole('button', { name: 'All', selected: true })).toHaveLength(2);
    for (const name of ['v1', 'v2', 'Wins', 'Losses', 'Draws', 'Any', 'On the play', 'On the draw', 'League', 'FNM', 'RCQ', 'Burn', 'Tron', 'Amulet Titan']) {
      expect(button(name)).toBeOnTheScreen();
    }
  });

  test('text search matches any field, every word must appear, and Clear filters resets', async () => {
    const { user } = await openApp('/deck/1/matches', seedHistory);
    const search = await screen.findByPlaceholderText('Opponent, deck, event, notes, sideboarding…');
    await user.type(search, 'moon');
    // Notes ("Moon wins") and sideboarding ("+2 Blood Moon") both count.
    expect(await screen.findByText('2 of 12 matches · 2-0')).toBeOnTheScreen();
    expect(screen.getByText('vs Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByText('vs Tron')).toBeOnTheScreen();

    await user.clear(search);
    await user.type(search, 'bob fnm');
    expect(await screen.findByText('1 of 12 matches · 0-1')).toBeOnTheScreen();
    await user.clear(search);
    await user.type(search, 'bob rcq');
    expect(await screen.findByText('No matches fit these filters')).toBeOnTheScreen();
    expect(screen.getByText('0 of 12 matches · 0-0')).toBeOnTheScreen();

    await user.press(button('Clear filters'));
    expect(screen.getByText('12 matches · 9-2-1')).toBeOnTheScreen();
    expect(search.props.value).toBe('');
  });

  test('version, result, play/draw, event and opponent deck filters combine and show the record of the selection', async () => {
    const { user } = await openApp('/deck/1/matches', seedHistory);
    await screen.findByText('12 matches · 9-2-1');

    await user.press(button('v1'));
    expect(selected('v1')).toBeOnTheScreen();
    expect(screen.getByText('2 of 12 matches · 1-1')).toBeOnTheScreen();
    await user.press(button('Losses'));
    expect(screen.getByText('1 of 12 matches · 0-1')).toBeOnTheScreen();
    expect(screen.getByText('vs Tron')).toBeOnTheScreen();
    // Tapping a selected chip clears that filter.
    await user.press(button('Losses'));
    expect(screen.getByText('2 of 12 matches · 1-1')).toBeOnTheScreen();
    await user.press(screen.getAllByRole('button', { name: 'All' })[0]);
    expect(screen.getByText('12 matches · 9-2-1')).toBeOnTheScreen();

    await user.press(button('On the draw'));
    expect(screen.getByText('1 of 12 matches · 0-1')).toBeOnTheScreen();
    await user.press(button('Any'));

    await user.press(button('RCQ'));
    expect(screen.getByText('2 of 12 matches · 1-0-1')).toBeOnTheScreen();
    await user.press(button('Draws'));
    expect(screen.getByText('1 of 12 matches · 0-0-1')).toBeOnTheScreen();
    expect(screen.getByText('vs Burn')).toBeOnTheScreen();
    await user.press(button('Clear filters'));

    await user.press(button('Burn'));
    expect(screen.getByText('9 of 12 matches · 7-1-1')).toBeOnTheScreen();
    await user.press(button('v1'));
    expect(screen.getByText('No matches fit these filters')).toBeOnTheScreen();
    expect(screen.getByText('Try clearing a filter or the search.')).toBeOnTheScreen();
    await user.press(button('Amulet Titan'));
    expect(screen.getByText('1 of 12 matches · 1-0')).toBeOnTheScreen();
  });

  test('opening the page with a version in the URL starts filtered to it', async () => {
    await openApp('/deck/1/matches?version=2', seedHistory);
    expect(await screen.findByText('10 of 12 matches · 8-1-1')).toBeOnTheScreen();
    expect(selected('v2')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeOnTheScreen();
  });

  test('event and opponent deck chips are only offered when there is more than one', async () => {
    await openApp('/deck/1/matches', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { opponent_deck: 'Burn', event: 'FNM', event_uid: 'f', played_at: '2026-12-01' });
      await seedMatch(db, id, { opponent_deck: 'Burn', event: 'FNM', event_uid: 'f', played_at: '2026-12-02' });
    });
    expect(await screen.findByText('2 matches · 0-0-2')).toBeOnTheScreen();
    expect(screen.queryByText('Event')).toBeNull();
    expect(screen.queryByText('Opponent deck')).toBeNull();
    expect(screen.getByText('Version')).toBeOnTheScreen();
    expect(screen.getByText('Result')).toBeOnTheScreen();
    expect(screen.getByText('Game 1')).toBeOnTheScreen();
  });
});
