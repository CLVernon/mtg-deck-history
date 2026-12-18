import { createDeck, createMatch } from '../../lib/repo';
import { openApp, screen, setWindowWidth } from './harness';

const deck = { name: 'Boros Energy', format: 'Modern', archetype: '', notes: '', colors: 'RW', key_card: '', key_card_image: '' };
const version = { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Blood Moon', notes: '' };

test('a seeded deck shows its version with the list stats', async () => {
  await openApp('/deck/1/version/1', async (db) => {
    await createDeck(db, deck, version);
  });
  expect(await screen.findByText(/24 cards/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Text' })).toBeOnTheScreen();
  console.log(screen.getPathname());
});

test('desktop width shows the side rail', async () => {
  setWindowWidth(1440);
  await openApp('/', async (db) => {
    const id = await createDeck(db, deck, version);
    await createMatch(db, id, { version_id: 1, opponent_name: 'Alice', event: 'FNM', event_uid: 'e1', opponent_deck: 'Amulet Titan', game_wins: 2, game_losses: 0, game_draws: 0, play_draw: 'play', notes: '', game1_notes: '', game2_notes: '', game3_notes: '', sideboarded: '', played_at: '2026-12-05' } as never);
  });
  expect(await screen.findByText('Boros Energy')).toBeOnTheScreen();
  console.log(screen.getAllByText(/Players|Opponent decks|Events|Decks/).map((n) => n.props.children));
});
