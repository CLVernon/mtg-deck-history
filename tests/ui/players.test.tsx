// The Players tab (/players) and a player's page (/player/[name]).
// README: "Players tab: your record against each opponent, by their deck,
// by your deck and by event, with history."
import { openApp, screen, setWindowWidth } from './harness';
import { cardOf, itemOf as itemHolding, sectionOf, tile } from './resultsQueries';
import { seedDeck, seedMatch } from './resultsSeed';
import { seedTwoDecks } from './resultsTabsSeed';

const itemOf = (text: string) => itemHolding(screen.getByText(text));

describe('Players tab', () => {
  test('lists each opponent, most played first, with matches, last date, win rate and record', async () => {
    await openApp('/players', seedTwoDecks);
    expect(await screen.findByText('4 players, most played first')).toBeOnTheScreen();
    const titles = screen.getAllByText(/^(Alice|Bob|Cy|Unknown player)$/).map((t) => t.props.children);
    // Alice has the most matches; the one-match players are ranked by win rate, no decided match last.
    expect(titles).toEqual(['Alice', 'Unknown player', 'Bob', 'Cy']);
    expect(screen.queryByText('alice')).toBeNull();

    const alice = itemOf('Alice');
    expect(alice.getByText('4 matches · last 2026-12-07')).toBeOnTheScreen();
    expect(alice.getByText('75%')).toBeOnTheScreen();
    expect(alice.getByText('3-1')).toBeOnTheScreen();
    const bob = itemOf('Bob');
    expect(bob.getByText('1 match · last 2026-12-02')).toBeOnTheScreen();
    expect(bob.getByText('0%')).toBeOnTheScreen();
    expect(bob.getByText('0-1')).toBeOnTheScreen();
    const cy = itemOf('Cy');
    expect(cy.getByText('–')).toBeOnTheScreen();
    expect(cy.getByText('0-0-1')).toBeOnTheScreen();
    // A match without an opponent name is counted but cannot be opened.
    expect(screen.getByText('Unknown player')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Unknown player/ })).toBeNull();
  });

  test('opening a player shows their page', async () => {
    const { user, getSearchParams } = await openApp('/players', seedTwoDecks);
    await user.press(await screen.findByText('Alice'));
    expect(screen).toHaveSegments(['(tabs)', '(players)', 'player', '[name]']);
    expect(getSearchParams()).toMatchObject({ name: 'Alice' });
    expect(await screen.findByText('Their decks')).toBeOnTheScreen();
  });

  test('with no opponents logged the tab says so', async () => {
    await openApp('/players', async (db) => {
      await seedDeck(db);
    });
    expect(await screen.findByText('No opponents yet')).toBeOnTheScreen();
  });
});

describe('player page', () => {
  test('shows the record, recent form, play vs draw and the match history against them', async () => {
    await openApp('/player/Alice', seedTwoDecks);
    expect(await screen.findByText('Match history')).toBeOnTheScreen();
    expect(tile('Matches').getByText('4')).toBeOnTheScreen();
    expect(tile('Matches').getByText('3-1')).toBeOnTheScreen();
    expect(tile('Match win rate').getByText('75%')).toBeOnTheScreen();
    expect(tile('Games').getByText('6-2')).toBeOnTheScreen();
    expect(screen.getByText('Last 4 matches, oldest to newest')).toBeOnTheScreen();
    const playDraw = cardOf('Play vs draw', 'On the play');
    expect(playDraw.getByText('3-0 · 3 matches')).toBeOnTheScreen();
    expect(playDraw.getByText('0-1 · 1 match')).toBeOnTheScreen();

    // Rows name your deck and theirs (the player is a given here), with event, version and play/draw.
    expect(screen.getAllByText(/^(Boros Energy|Jeskai Control) vs /)).toHaveLength(4);
    expect(screen.getByText('Jeskai Control vs Amulet Titan')).toBeOnTheScreen();
    expect(screen.getByText('FNM · v1 · on the draw')).toBeOnTheScreen();
    expect(screen.getByText('Boros Energy vs Burn')).toBeOnTheScreen();
    expect(screen.getByText('RCQ · v2 · on the play')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  test('breaks the record down by their deck, by your deck and by event', async () => {
    await openApp('/player/alice', seedTwoDecks);
    expect(await screen.findByText('Their decks')).toBeOnTheScreen();
    const theirs = sectionOf('Their decks', 'Amulet Titan');
    expect(theirs.getByText('1-1 · 2 matches')).toBeOnTheScreen();
    expect(theirs.getByText('Burn')).toBeOnTheScreen();
    expect(theirs.getByText('Tron')).toBeOnTheScreen();
    expect(theirs.getAllByText('1-0 · 1 match')).toHaveLength(2);

    const mine = sectionOf('My decks', 'Boros Energy');
    expect(mine.getByText('3-0 · 3 matches')).toBeOnTheScreen();
    expect(mine.getByText('Jeskai Control')).toBeOnTheScreen();
    expect(mine.getByText('0-1 · 1 match')).toBeOnTheScreen();

    const events = sectionOf('Events', 'FNM');
    expect(events.getByText('2-1 · 3 matches')).toBeOnTheScreen();
    expect(events.getByText('RCQ')).toBeOnTheScreen();
    expect(events.getByText('1-0 · 1 match')).toBeOnTheScreen();
  });

  test('the breakdown bars link to the opponent deck and to your deck', async () => {
    const { user } = await openApp('/player/Alice', seedTwoDecks);
    await user.press(await screen.findByText('Jeskai Control'));
    expect(screen).toHavePathname('/deck/2');
    expect(await screen.findByText('Jeskai Control')).toBeOnTheScreen();
  });

  test('a player with no matches shows an empty state', async () => {
    await openApp('/player/Nobody', seedTwoDecks);
    expect(await screen.findByText('No matches against this player')).toBeOnTheScreen();
  });

  test('the events breakdown is left out when they were all at one event', async () => {
    await openApp('/player/Alice', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { opponent_name: 'Alice', event: 'FNM', event_uid: 'f', played_at: '2026-12-01' });
      await seedMatch(db, id, { opponent_name: 'Alice', event: 'FNM', event_uid: 'f', played_at: '2026-12-02' });
    });
    expect(await screen.findByText('Their decks')).toBeOnTheScreen();
    expect(screen.getByText('My decks')).toBeOnTheScreen();
    // "Events" is only the tab's label now; no FNM bar is drawn.
    expect(screen.getAllByText('Events')).toHaveLength(1);
    expect(screen.queryByText('FNM')).toBeNull();
    expect(screen.getByText('Unknown deck')).toBeOnTheScreen();
  });

  test('on a wide screen the tab carries a title with how many opponents were faced', async () => {
    setWindowWidth(1440);
    await openApp('/players', seedTwoDecks);
    expect(await screen.findByText('4 opponents faced')).toBeOnTheScreen();
  });
});
