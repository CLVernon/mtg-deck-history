// The Events tab (/events), an event's page (/event/[id]) with its rename,
// and the deck page's recent events. README: "Events tab".
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createVersion } from '../../lib/repo';
import { database, openApp, screen, setWindowWidth } from './harness';
import { itemOf, sectionOf, tile } from './resultsQueries';
import { DECK, outcome, seedDeck, seedMatch, VERSION } from './resultsSeed';

// notifyAsync would show an Alert that never closes under test.
jest.mock('@/lib/confirm', () => ({ confirmAsync: jest.fn(async () => true), notifyAsync: jest.fn(async () => undefined) }));
const { notifyAsync } = jest.requireMock('@/lib/confirm') as { notifyAsync: jest.Mock };

const button = (name: string | RegExp) => screen.getByRole('button', { name });

/**
 * Boros Energy (v1, v2) and Jeskai Control (v1):
 *   RCQ Leeds (uid rcq): 12-13 Boros v1 W Alice/Amulet Titan play (typed "rcq leeds") · 12-14 Boros v2 L Bob/Tron draw · 12-14 Jeskai W Cy/Burn
 *   FNM (uid f3): 12-12 Boros W
 *   FNM (uid f1, started 18:00) and FNM (uid f2, started 19:00): both 12-05, Boros, W and L
 *   Casual Modern (no uid): 11-20 and 12-03, Boros, W W
 *   Legacy Night (no uid): 12-01 twice (W, typed "legacy night"; L) and 12-02 once (W), Boros
 *   one match with no event on 12-10
 */
async function seedEvents(db: SQLiteDatabase) {
  const boros = await seedDeck(db);
  await createVersion(db, boros, VERSION);
  const jeskai = await createDeck(db, { ...DECK, name: 'Jeskai Control', colors: 'WUR' }, { ...VERSION, decklist: '' });
  await seedMatch(db, boros, { version_id: 1, opponent_name: 'Alice', opponent_deck: 'Amulet Titan', event: 'rcq leeds', event_uid: 'rcq', play_draw: 'play', played_at: '2026-12-13', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 2, opponent_name: 'Bob', opponent_deck: 'Tron', event: 'RCQ Leeds', event_uid: 'rcq', play_draw: 'draw', played_at: '2026-12-14', ...outcome('L') });
  await seedMatch(db, jeskai, { version_id: 3, opponent_name: 'Cy', opponent_deck: 'Burn', event: 'RCQ Leeds', event_uid: 'rcq', played_at: '2026-12-14', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 2, event: 'FNM', event_uid: 'f3', played_at: '2026-12-12', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 1, event: 'FNM', event_uid: 'f1', played_at: '2026-12-05', ...outcome('W') }, '2026-12-05T18:00:00.000Z');
  await seedMatch(db, boros, { version_id: 1, event: 'FNM', event_uid: 'f2', played_at: '2026-12-05', ...outcome('L') }, '2026-12-05T19:00:00.000Z');
  await seedMatch(db, boros, { version_id: 1, event: 'Casual Modern', event_uid: '', played_at: '2026-11-20', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 1, event: 'Casual Modern', event_uid: '', played_at: '2026-12-03', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 1, event: 'legacy night', event_uid: '', played_at: '2026-12-01', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 1, event: 'Legacy Night', event_uid: '', played_at: '2026-12-01', ...outcome('L') });
  await seedMatch(db, boros, { version_id: 1, event: 'Legacy Night', event_uid: '', played_at: '2026-12-02', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 2, played_at: '2026-12-10', ...outcome('W') });
}

const EVENT_TITLE = /^(RCQ Leeds|FNM|FNM \(\d\)|Casual Modern|Legacy Night)$/;

describe('Events tab', () => {
  test('lists every event most recent first with its days, decks played, win rate and record', async () => {
    await openApp('/events', seedEvents);
    expect(await screen.findByText('Most recent first · 1 match logged without an event')).toBeOnTheScreen();
    const titles = screen.getAllByText(EVENT_TITLE).map((t) => t.props.children as string);
    expect(titles).toHaveLength(7);
    expect(titles.slice(0, 2)).toEqual(['RCQ Leeds', 'FNM']);
    expect(titles.slice(2, 4).sort()).toEqual(['FNM (1)', 'FNM (2)']);
    expect(titles.slice(4)).toEqual(['Casual Modern', 'Legacy Night', 'Legacy Night']);
    expect(screen.queryByText('legacy night')).toBeNull();
    expect(screen.queryByText('rcq leeds')).toBeNull();

    const rcq = itemOf(screen.getByText('RCQ Leeds'));
    expect(rcq.getByText('13–14 Dec 2026 · Boros Energy, Jeskai Control')).toBeOnTheScreen();
    expect(rcq.getByText('67%')).toBeOnTheScreen();
    expect(rcq.getByText('2-1')).toBeOnTheScreen();
    const fnm = itemOf(screen.getByText('FNM'));
    expect(fnm.getByText('12 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(fnm.getByText('1-0')).toBeOnTheScreen();
  });

  test('a two-day tournament is one event; two leagues on one day stay apart and are numbered in the order they started', async () => {
    await openApp('/events', seedEvents);
    await screen.findByText('RCQ Leeds');
    expect(screen.getAllByText(/RCQ Leeds/)).toHaveLength(1);
    const first = itemOf(screen.getByText('FNM (1)'));
    expect(first.getByText('5 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(first.getByText('1-0')).toBeOnTheScreen();
    const second = itemOf(screen.getByText('FNM (2)'));
    expect(second.getByText('5 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(second.getByText('0-1')).toBeOnTheScreen();
  });

  test('matches without an event id still group by name and day, casual ones by name alone', async () => {
    await openApp('/events', seedEvents);
    await screen.findByText('RCQ Leeds');
    const casual = itemOf(screen.getByText('Casual Modern'));
    expect(casual.getByText('20 Nov – 3 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(casual.getByText('2-0')).toBeOnTheScreen();
    const nights = screen.getAllByText('Legacy Night').map(itemOf);
    expect(nights[0].getByText('2 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(nights[0].getByText('1-0')).toBeOnTheScreen();
    expect(nights[1].getByText('1 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(nights[1].getByText('1-1')).toBeOnTheScreen();
  });

  test('opening a legacy event shows its matches', async () => {
    const { user, getSearchParams } = await openApp('/events', seedEvents);
    await screen.findByText('RCQ Leeds');
    await user.press(screen.getAllByText('Legacy Night')[1]);
    expect(screen).toHaveSegments(['(tabs)', '(events)', 'event', '[id]']);
    expect(getSearchParams()).toMatchObject({ id: 'legacy night|2026-12-01' });
    expect(await screen.findByText('1 Dec 2026 · Boros Energy')).toBeOnTheScreen();
    expect(tile('Matches').getByText('2')).toBeOnTheScreen();
    expect(tile('Matches').getByText('1-1')).toBeOnTheScreen();
  });

  test('with nothing logged under an event the tab says so', async () => {
    await openApp('/events', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { played_at: '2026-12-01' });
    });
    expect(await screen.findByText('No events yet')).toBeOnTheScreen();
  });

  test('on a wide screen the tab carries a title with the number of events', async () => {
    setWindowWidth(1440);
    await openApp('/events', seedEvents);
    expect(await screen.findByText('7 events played')).toBeOnTheScreen();
  });
});

describe('event page', () => {
  test('shows the days, decks, record, matches and breakdowns by your deck, opponent and their deck', async () => {
    const { user, getSearchParams } = await openApp('/events', seedEvents);
    await user.press(await screen.findByText('RCQ Leeds'));
    expect(getSearchParams()).toMatchObject({ id: 'rcq' });
    expect(await screen.findByText('13–14 Dec 2026 · Boros Energy, Jeskai Control')).toBeOnTheScreen();
    expect(tile('Matches').getByText('3')).toBeOnTheScreen();
    expect(tile('Matches').getByText('2-1')).toBeOnTheScreen();
    expect(tile('Match win rate').getByText('67%')).toBeOnTheScreen();
    expect(screen.getByText('Last 3 matches, oldest to newest')).toBeOnTheScreen();
    // Rows name both decks and the opponent; the event itself is not repeated.
    expect(screen.getByText('Boros Energy vs Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByText('Alice · on the play')).toBeOnTheScreen();
    expect(screen.getByText('Boros Energy vs Tron')).toBeOnTheScreen();
    expect(screen.getByText('Bob · on the draw')).toBeOnTheScreen();
    expect(itemOf(screen.getByText('Jeskai Control vs Burn')).getByText('Cy')).toBeOnTheScreen();

    const mine = sectionOf('My decks', 'Boros Energy');
    expect(mine.getByText('1-1 · 2 matches')).toBeOnTheScreen();
    expect(mine.getByText('Jeskai Control')).toBeOnTheScreen();
    expect(mine.getByText('1-0 · 1 match')).toBeOnTheScreen();
    const opponents = sectionOf('Opponents', 'Alice');
    expect(opponents.getByText('Bob')).toBeOnTheScreen();
    expect(opponents.getByText('0-1 · 1 match')).toBeOnTheScreen();
    const theirs = sectionOf('Their decks', 'Amulet Titan');
    expect(theirs.getByText('Tron')).toBeOnTheScreen();
    expect(theirs.getByText('Burn')).toBeOnTheScreen();
    expect(theirs.getAllByText('1-0 · 1 match')).toHaveLength(2);
  });

  test('renaming moves every match of the event and leaves other events alone', async () => {
    const { user } = await openApp('/event/rcq', seedEvents);
    expect(await screen.findByText('Rename')).toBeOnTheScreen();
    const field = screen.getByPlaceholderText('RCQ Leeds');
    expect(button('Rename event')).toBeDisabled();

    // The same name (case ignored) is not a rename.
    await user.type(field, 'rcq leeds');
    expect(button('Rename event')).not.toBeDisabled();
    await user.press(button('Rename event'));
    expect(notifyAsync).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, 'RCQ Leeds Open');
    await user.press(button('Rename event'));
    expect(notifyAsync).toHaveBeenCalledWith('Event renamed', '3 matches now under “RCQ Leeds Open”.');
    const rows = database().raw.prepare('SELECT event, event_uid FROM matches ORDER BY id').all() as { event: string; event_uid: string }[];
    expect(rows.filter((r) => r.event_uid === 'rcq').map((r) => r.event)).toEqual(['RCQ Leeds Open', 'RCQ Leeds Open', 'RCQ Leeds Open']);
    expect(rows.filter((r) => r.event_uid !== 'rcq').map((r) => r.event)).toEqual(['FNM', 'FNM', 'FNM', 'Casual Modern', 'Casual Modern', 'legacy night', 'Legacy Night', 'Legacy Night', '']);
    expect(await screen.findByText('13–14 Dec 2026 · Boros Energy, Jeskai Control')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('RCQ Leeds Open')).toBeOnTheScreen();
  });

  test('an event id with no matches shows an empty state', async () => {
    await openApp('/event/nothing', seedEvents);
    expect(await screen.findByText('No matches under this event')).toBeOnTheScreen();
  });
});

describe('deck page recent events', () => {
  test("shows the deck's last five events with the versions played and its record there, and links to all events", async () => {
    const { user, getSearchParams } = await openApp('/deck/1', seedEvents);
    expect(await screen.findByText('Recent events')).toBeOnTheScreen();
    const titles = screen.getAllByText(EVENT_TITLE).map((t) => t.props.children as string);
    expect(titles).toHaveLength(5);
    expect(titles.slice(0, 2)).toEqual(['RCQ Leeds', 'FNM']);
    expect(titles[4]).toBe('Casual Modern');
    expect(screen.queryByText('Legacy Night')).toBeNull();
    const rcq = itemOf(screen.getByText('RCQ Leeds'));
    expect(rcq.getByText('13–14 Dec 2026 · v2, v1')).toBeOnTheScreen();
    expect(rcq.getByText('1-1')).toBeOnTheScreen();

    await user.press(screen.getByText('RCQ Leeds'));
    expect(getSearchParams()).toMatchObject({ id: 'rcq' });
    expect(await screen.findByText('13–14 Dec 2026 · Boros Energy, Jeskai Control')).toBeOnTheScreen();
  });

  test('All events opens the Events tab', async () => {
    const { user } = await openApp('/deck/1', seedEvents);
    await user.press(await screen.findByRole('button', { name: 'All events' }));
    expect(screen).toHavePathname('/events');
    expect(await screen.findByText('RCQ Leeds')).toBeOnTheScreen();
  });
});
