// The Opp. decks tab (/opponent-decks) and an archetype's page (/opponent-deck/[name]).
// README: "Opp. decks tab: your record against each archetype, filterable to a
// single one of your decks, with breakdowns by your deck and version, by
// pilot, and every sideboard plan you have written for it."
import { openApp, screen, setWindowWidth } from './harness';
import { itemOf as itemHolding, sectionOf, tile } from './resultsQueries';
import { seedDeck, seedMatch } from './resultsSeed';
import { seedTwoDecks } from './resultsTabsSeed';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const selected = (name: string | RegExp) => screen.getByRole('button', { name, selected: true });
const itemOf = (text: string) => itemHolding(screen.getByText(text));

describe('Opp. decks tab', () => {
  test('lists each archetype, most played first, with matches, last date, win rate and record', async () => {
    await openApp('/opponent-decks', seedTwoDecks);
    expect(await screen.findByText('Most played first, with all your decks')).toBeOnTheScreen();
    const titles = screen.getAllByText(/^(Amulet Titan|Tron|Burn|Unknown deck)$/).map((t) => t.props.children);
    // Two matches each; Burn's undefeated record ranks it first, the 50% pair are alphabetical.
    expect(titles).toEqual(['Burn', 'Amulet Titan', 'Tron', 'Unknown deck']);
    expect(screen.queryByText('amulet titan')).toBeNull();

    const titan = itemOf('Amulet Titan');
    expect(titan.getByText('2 matches · last 2026-12-05')).toBeOnTheScreen();
    expect(titan.getByText('50%')).toBeOnTheScreen();
    expect(titan.getByText('1-1')).toBeOnTheScreen();
    const burn = itemOf('Burn');
    expect(burn.getByText('2 matches · last 2026-12-07')).toBeOnTheScreen();
    expect(burn.getByText('100%')).toBeOnTheScreen();
    expect(burn.getByText('1-0-1')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Unknown deck/ })).toBeNull();
  });

  test('can be limited to one of your decks, which carries into the archetype page', async () => {
    const { user, getSearchParams } = await openApp('/opponent-decks', seedTwoDecks);
    await screen.findByText('Most played first, with all your decks');
    expect(selected('All my decks')).toBeOnTheScreen();
    await user.press(button('Jeskai Control'));
    expect(selected('Jeskai Control')).toBeOnTheScreen();
    expect(screen.getByText('Most played first, with Jeskai Control')).toBeOnTheScreen();
    expect(screen.queryByText('Tron')).toBeNull();
    expect(screen.queryByText('Burn')).toBeNull();
    expect(itemOf('Amulet Titan').getByText('1 match · last 2026-12-05')).toBeOnTheScreen();
    expect(itemOf('Amulet Titan').getByText('0-1')).toBeOnTheScreen();

    // Tapping the selected deck again goes back to all decks.
    await user.press(button('Jeskai Control'));
    expect(selected('All my decks')).toBeOnTheScreen();
    expect(screen.getByText('Tron')).toBeOnTheScreen();

    await user.press(button('Jeskai Control'));
    await user.press(screen.getByText('Amulet Titan'));
    expect(screen).toHaveSegments(['(tabs)', '(opponents)', 'opponent-deck', '[name]']);
    expect(getSearchParams()).toMatchObject({ name: 'Amulet Titan', deck: '2' });
    expect(await screen.findByText('Pilots')).toBeOnTheScreen();
    expect(selected('Jeskai Control')).toBeOnTheScreen();
    expect(tile('Matches').getByText('1')).toBeOnTheScreen();
  });

  test('the deck filter is only offered when more than one of your decks has matches', async () => {
    await openApp('/opponent-decks', async (db) => {
      const id = await seedDeck(db);
      await seedMatch(db, id, { opponent_deck: 'Burn', played_at: '2026-12-01' });
    });
    expect(await screen.findByText('Burn')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'All my decks' })).toBeNull();
  });

  test('with no matches logged the tab says so', async () => {
    await openApp('/opponent-decks', async (db) => {
      await seedDeck(db);
    });
    expect(await screen.findByText('No opponent decks yet')).toBeOnTheScreen();
  });
});

describe('opponent deck page', () => {
  test('shows the record, the matches (matched ignoring case) and who piloted it', async () => {
    await openApp('/opponent-deck/amulet%20titan', seedTwoDecks);
    expect(await screen.findByText('Match history')).toBeOnTheScreen();
    expect(tile('Matches').getByText('2')).toBeOnTheScreen();
    expect(tile('Matches').getByText('1-1')).toBeOnTheScreen();
    expect(tile('Match win rate').getByText('50%')).toBeOnTheScreen();
    // The row shows the name as typed on that match.
    expect(screen.getByText('Boros Energy vs alice')).toBeOnTheScreen();
    expect(screen.getByText('FNM · v1 · on the play')).toBeOnTheScreen();
    expect(screen.getByText('Jeskai Control vs Alice')).toBeOnTheScreen();
    expect(screen.getByText('FNM · v1 · on the draw')).toBeOnTheScreen();
    expect(screen.getByText('Matched on deck name, ignoring case. Keep names consistent to keep stats together.')).toBeOnTheScreen();
    const pilots = sectionOf('Pilots', 'Alice');
    expect(pilots.getByText('1-1 · 2 matches')).toBeOnTheScreen();
    expect(pilots.getByText('50%')).toBeOnTheScreen();
  });

  test('breaks the record down by your deck and by deck version', async () => {
    await openApp('/opponent-deck/Amulet%20Titan', seedTwoDecks);
    expect(await screen.findByText('My decks against it')).toBeOnTheScreen();
    const byDeck = sectionOf('My decks against it', 'Boros Energy');
    expect(byDeck.getByText('1-0 · 1 match')).toBeOnTheScreen();
    expect(byDeck.getByText('Jeskai Control')).toBeOnTheScreen();
    expect(byDeck.getByText('0-1 · 1 match')).toBeOnTheScreen();
    const byVersion = sectionOf('By deck version', 'Boros Energy v1');
    expect(byVersion.getByText('1-0 · 1 match')).toBeOnTheScreen();
    expect(byVersion.getByText('Jeskai Control v1')).toBeOnTheScreen();
    expect(byVersion.getByText('0-1 · 1 match')).toBeOnTheScreen();
  });

  test('lists every sideboard plan written for it, across decks and versions, and opens one', async () => {
    const { user } = await openApp('/opponent-deck/Amulet%20Titan', seedTwoDecks);
    expect(await screen.findByText('Sideboard plans')).toBeOnTheScreen();
    const plans = sectionOf('Sideboard plans', 'Race them');
    const titles = plans.getAllByText(/^(Boros Energy|Jeskai Control) v\d$/).map((t) => t.props.children);
    expect(titles).toEqual(['Boros Energy v2', 'Boros Energy v1', 'Jeskai Control v1']);
    expect(plans.getByText('+2 Blood Moon\n-2 Thoughtseize')).toBeOnTheScreen();
    expect(plans.getByText('Race them')).toBeOnTheScreen();
    expect(plans.getByText('+1 Wear // Tear\n-1 Lightning Bolt')).toBeOnTheScreen();
    expect(screen.queryByText('+3 Blood Moon\n-3 Lightning Bolt')).toBeNull();

    await user.press(plans.getByText('Boros Energy v1'));
    expect(screen).toHavePathname('/deck/1/version/1/guide/1');
  });

  test('limiting the page to one of your decks limits the matches and the plans', async () => {
    const { user } = await openApp('/opponent-deck/Amulet%20Titan', seedTwoDecks);
    await screen.findByText('Sideboard plans');
    await user.press(button('Boros Energy'));
    expect(selected('Boros Energy')).toBeOnTheScreen();
    expect(tile('Matches').getByText('1')).toBeOnTheScreen();
    expect(screen.queryByText('Jeskai Control vs Alice')).toBeNull();
    expect(screen.queryByText('My decks against it')).toBeNull();
    expect(screen.queryByText('By deck version')).toBeNull();
    expect(screen.queryByText('Jeskai Control v1')).toBeNull();
    expect(screen.getByText('Boros Energy v1')).toBeOnTheScreen();
    expect(screen.getByText('Boros Energy v2')).toBeOnTheScreen();
  });

  test('a deck that has a plan but no matches against the archetype still shows the plan', async () => {
    await openApp('/opponent-deck/Tron?deck=2', seedTwoDecks);
    expect(await screen.findByText('No matches with this deck against it')).toBeOnTheScreen();
    expect(screen.getByText('Sideboard plans')).toBeOnTheScreen();
    expect(screen.getByText('Jeskai Control v1')).toBeOnTheScreen();
    expect(screen.getByText('+3 Blood Moon\n-3 Lightning Bolt')).toBeOnTheScreen();
  });

  test('an archetype nothing was recorded against shows an empty state', async () => {
    await openApp('/opponent-deck/Dredge', seedTwoDecks);
    expect(await screen.findByText('Nothing recorded against this deck')).toBeOnTheScreen();
  });

  test('on a wide screen the tab carries a title with how many archetypes were faced', async () => {
    setWindowWidth(1440);
    await openApp('/opponent-decks', seedTwoDecks);
    expect(await screen.findByText('4 archetypes faced with all your decks')).toBeOnTheScreen();
  });
});
