// The New version and Edit version modals: numbering, the row editor, pasting, the visual pane and what is saved.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createGuideEntry, createMatch, createVersion, getVersion, listGuideEntries, listVersions } from '../../lib/repo';
import { database, fireEvent, openApp, screen, setWindowWidth, waitFor, within } from './harness';

const boros = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };
const LIST = '4 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Blood Moon';

/** Boros Energy with v1 (the list above) and two sideboard plans. */
async function seedDeck(db: SQLiteDatabase) {
  await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: LIST, notes: '' });
  await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt', notes: '' });
  await createGuideEntry(db, 1, { opponent_deck: 'Eldrazi Tron', cards_in: '', cards_out: '', notes: 'Race' });
}

/** Opens the deck page and presses New version, so the modal has a page to return to. */
async function openNewVersion(seed: (db: SQLiteDatabase) => Promise<void> = seedDeck) {
  const app = await openApp('/deck/1', seed);
  await screen.findByText('Versions');
  await app.user.press(screen.getByRole('button', { name: 'New version' }));
  await waitFor(() => expect(screen).toHavePathname('/deck/1/version/new'));
  await screen.findByRole('button', { name: 'Create version' });
  return app;
}

/** The flex direction of the nearest ancestor of the visual pane's label that also holds the "Main deck" rows. */
function paneLayout(label: ReturnType<typeof screen.getByText>): string | undefined {
  const { StyleSheet } = require('react-native');
  let node = label.parent;
  for (let i = 0; i < 12 && node; i += 1) {
    if (within(node).queryByText('Main deck')) return StyleSheet.flatten(node.props.style)?.flexDirection;
    node = node.parent;
  }
  throw new Error('no ancestor holds both the rows and the visual pane');
}

beforeEach(() => {
  setWindowWidth(390);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('New version numbering', () => {
  test('offers Minor (v1.1) and Major (v2) and previews the number', async () => {
    const { user } = await openNewVersion();
    expect(screen.getByText('Change')).toBeOnTheScreen();
    expect(screen.getByText('This will be v1.1')).toBeOnTheScreen();
    expect(screen.getByText('A few card swaps or sideboard tweaks.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Major · v2' }));
    expect(screen.getByText('This will be v2')).toBeOnTheScreen();
    expect(screen.getByText('A new build or a significant overhaul.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Minor · v1.1' }));
    expect(screen.getByText('This will be v1.1')).toBeOnTheScreen();
  });

  test('after v1.1 a minor change is v1.2 and a major one is still v2', async () => {
    await openNewVersion(async (db) => {
      await seedDeck(db);
      await createVersion(db, 1, { label: '', moxfield_url: '', decklist: LIST, notes: '' }, { kind: 'minor' });
    });
    expect(screen.getByRole('button', { name: 'Minor · v1.2' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Major · v2' })).toBeOnTheScreen();
    expect(screen.getByText('This will be v1.2')).toBeOnTheScreen();
  });

  test('the first version of a deck is v1 with no choice to make', async () => {
    const { user } = await openApp('/deck/1', async (db) => {
      await createDeck(db, boros);
    });
    await user.press(await screen.findByRole('button', { name: 'Add version 1' }));
    expect(await screen.findByText('This will be v1')).toBeOnTheScreen();
    expect(screen.queryByText('Change')).toBeNull();
    expect(screen.queryByText('Copy sideboard guide')).toBeNull();
    // Nothing to start from: the rows are empty.
    expect(screen.getByPlaceholderText('Add a card')).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('Lightning Bolt')).toBeNull();
  });
});

describe('New version rows', () => {
  test('starts with the previous version\u2019s list in the rows, main deck and sideboard apart', async () => {
    await openNewVersion();
    expect(screen.getByText('Main deck')).toBeOnTheScreen();
    expect(screen.getByText('Sideboard')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Mountain')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.getByLabelText('4 copies')).toBeOnTheScreen();
    expect(screen.getByLabelText('20 copies')).toBeOnTheScreen();
    expect(screen.getByLabelText('2 copies')).toBeOnTheScreen();
    // An empty row waits at the end of each list.
    expect(screen.getByPlaceholderText('Add a card')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText('Add a sideboard card')).toBeOnTheScreen();
    // The totals: amber warning while the main deck is short of 60.
    expect(screen.getAllByText('24 cards · 36 more for 60')).toHaveLength(2);
    expect(screen.getByText('2 cards')).toBeOnTheScreen();
  });

  test('the − and + steppers change a row\u2019s count and the totals follow', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByRole('button', { name: 'More Lightning Bolt' }));
    expect(screen.getByLabelText('5 copies')).toBeOnTheScreen();
    expect(screen.getAllByText('25 cards · 35 more for 60')).toHaveLength(2);
    await user.press(screen.getByRole('button', { name: 'Fewer Lightning Bolt' }));
    await user.press(screen.getByRole('button', { name: 'Fewer Lightning Bolt' }));
    expect(screen.getByLabelText('3 copies')).toBeOnTheScreen();
    expect(screen.getAllByText('23 cards · 37 more for 60')).toHaveLength(2);
    // A row cannot go under one copy.
    await user.press(screen.getByRole('button', { name: 'Fewer Blood Moon' }));
    expect(screen.getByRole('button', { name: 'Fewer Blood Moon' })).toBeDisabled();
    // Blood Moon plus the two empty rows now read one copy.
    expect(screen.getAllByLabelText('1 copies')).toHaveLength(3);
  });

  test('removing a row drops the card and typing in the last row adds one', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByRole('button', { name: 'Remove Blood Moon' }));
    expect(screen.queryByDisplayValue('Blood Moon')).toBeNull();
    expect(screen.queryByText('2 cards')).toBeNull();
    await user.type(screen.getByPlaceholderText('Add a sideboard card'), 'Wear // Tear');
    expect(screen.getByDisplayValue('Wear // Tear')).toBeOnTheScreen();
    expect(screen.getByText('1 card')).toBeOnTheScreen();
    // A fresh empty row follows.
    expect(screen.getByPlaceholderText('Add a sideboard card').props.value).toBe('');
  });

  test('the totals say when the main deck reaches 60 and when the sideboard is over 15', async () => {
    await openNewVersion(async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: '40 Mountain\n20 Lightning Bolt\n\nSideboard\n16 Blood Moon', notes: '' });
    });
    expect(screen.getByText('60 cards')).toBeOnTheScreen();
    expect(screen.queryByText(/more for 60/)).toBeNull();
    expect(screen.getAllByText('16 cards · 1 over the limit of 15')).toHaveLength(2);
  });

  test('Limited wants 40 cards and Commander 100 with no sideboard', async () => {
    await openNewVersion(async (db) => {
      await createDeck(db, { ...boros, format: 'Limited' }, { label: '', moxfield_url: '', decklist: '4 Lightning Bolt\n20 Mountain', notes: '' });
    });
    expect(screen.getAllByText('24 cards · 16 more for 40')).toHaveLength(2);
  });

  test('Commander wants 100 cards and has no sideboard', async () => {
    await openNewVersion(async (db) => {
      await createDeck(db, { ...boros, format: 'Commander' }, { label: '', moxfield_url: '', decklist: LIST, notes: '' });
    });
    expect(screen.getAllByText('24 cards · 76 more for 100')).toHaveLength(2);
    expect(screen.getAllByText('2 cards · this format has no sideboard')).toHaveLength(2);
  });

  test('Paste a list instead turns an Arena export into rows and replaces the old ones', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByRole('button', { name: 'Paste a list instead' }));
    await user.type(
      screen.getByPlaceholderText(/4 Lightning Bolt/),
      'Deck\n4 Ragavan, Nimble Pilferer (MH2) 138\n4 Lightning Bolt (M21) 199\n\nSideboard\n3 Wear // Tear (DGM) 135\n1 Blood Moon (2X2) 109'
    );
    await user.press(screen.getByRole('button', { name: 'Use this list' }));
    expect(screen.getByDisplayValue('Ragavan, Nimble Pilferer')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Wear // Tear')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Blood Moon')).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('Mountain')).toBeNull();
    expect(screen.getByLabelText('3 copies')).toBeOnTheScreen();
    expect(screen.getAllByText('8 cards · 52 more for 60')).toHaveLength(2);
    expect(screen.getByText('4 cards')).toBeOnTheScreen();
    // The paste box is gone again.
    expect(screen.queryByRole('button', { name: 'Use this list' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Paste a list instead' })).toBeOnTheScreen();
  });

  test('Paste a list instead reads MTGO and plain text too, and Cancel keeps the rows', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByRole('button', { name: 'Paste a list instead' }));
    expect(screen.getByRole('button', { name: 'Use this list' })).toBeDisabled();
    await user.type(screen.getByPlaceholderText(/4 Lightning Bolt/), '2 Thoughtseize\n1 Fatal Push\n\n1 Damping Sphere');
    await user.press(screen.getByRole('button', { name: 'Use this list' }));
    expect(screen.getByDisplayValue('Thoughtseize')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Fatal Push')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Damping Sphere')).toBeOnTheScreen();
    expect(screen.getAllByText('3 cards · 57 more for 60')).toHaveLength(2);
    expect(screen.getByText('1 card')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Paste a list instead' }));
    await user.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByDisplayValue('Thoughtseize')).toBeOnTheScreen();
  });
});

describe('New version visual pane', () => {
  test('shows the list visually under the rows on a phone, with tiles for every card', async () => {
    await openNewVersion();
    const label = screen.getByText('Visual · tap a card to change its count or move it');
    expect(label).toBeOnTheScreen();
    expect(screen.getByLabelText('4 Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByLabelText('20 Mountain')).toBeOnTheScreen();
    expect(screen.getByLabelText('2 Blood Moon')).toBeOnTheScreen();
    expect(screen.getByText('Sideboard (2)')).toBeOnTheScreen();
    // The stats line sits above the columns as on the version page (no card data here, so no average).
    expect(screen.getByText(/^24 cards( · looking up cards…)?$/)).toBeOnTheScreen();
    // Stacked: the view holding both the rows and the pane is a column.
    expect(paneLayout(label)).not.toBe('row');
  });

  test('sits beside the rows on a desktop', async () => {
    setWindowWidth(1440);
    await openNewVersion();
    const label = screen.getByText('Visual · tap a card to change its count or move it');
    expect(paneLayout(label)).toBe('row');
    expect(screen.getByLabelText('4 Lightning Bolt')).toBeOnTheScreen();
  });

  test('is absent until the list has a card', async () => {
    const { user } = await openApp('/deck/1', async (db) => {
      await createDeck(db, boros);
    });
    await user.press(await screen.findByRole('button', { name: 'Add version 1' }));
    await screen.findByRole('button', { name: 'Create version' });
    expect(screen.queryByText(/^Visual · tap a card/)).toBeNull();
    await user.type(screen.getByPlaceholderText('Add a card'), 'Lightning Bolt');
    expect(await screen.findByText(/^Visual · tap a card/)).toBeOnTheScreen();
    expect(screen.getByLabelText('1 Lightning Bolt')).toBeOnTheScreen();
  });

  test('tapping a tile opens a preview whose Remove one / Add one change the rows', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByLabelText('4 Lightning Bolt'));
    expect(await screen.findByRole('button', { name: 'Remove one' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Remove one' }));
    expect(await screen.findByLabelText('3 Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByLabelText('3 copies')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add one' }));
    await user.press(screen.getByRole('button', { name: 'Add one' }));
    expect(await screen.findByLabelText('5 Lightning Bolt')).toBeOnTheScreen();
    expect(screen.getByLabelText('5 copies')).toBeOnTheScreen();
    expect(screen.getAllByText('25 cards · 35 more for 60')).toHaveLength(2);
    await user.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove one' })).toBeNull());
  });

  test('removing the last copy from the preview drops the card', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByLabelText('2 Blood Moon'));
    await user.press(await screen.findByRole('button', { name: 'Remove one' }));
    await user.press(screen.getByRole('button', { name: 'Remove one' }));
    await waitFor(() => expect(screen.queryByDisplayValue('Blood Moon')).toBeNull());
    expect(screen.queryByText('Sideboard (2)')).toBeNull();
    expect(screen.queryByLabelText(/Blood Moon/)).toBeNull();
  });

  test('"Move one to sideboard" moves a copy, and the preview follows the last copy across', async () => {
    const { user } = await openNewVersion();
    // Blood Moon starts with two copies in the sideboard.
    await user.press(screen.getByLabelText('2 Blood Moon'));
    await user.press(await screen.findByRole('button', { name: 'Move one to main deck' }));
    // One copy in each section now, so two tiles.
    await waitFor(() => expect(screen.getAllByLabelText('1 Blood Moon')).toHaveLength(2));
    // Rows: one Blood Moon in each list.
    expect(screen.getAllByDisplayValue('Blood Moon')).toHaveLength(2);
    expect(screen.getAllByText('25 cards · 35 more for 60')).toHaveLength(2);
    expect(screen.getByText('1 card')).toBeOnTheScreen();
    // Still previewing the sideboard copy.
    expect(screen.getByRole('button', { name: 'Move one to main deck' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Move one to main deck' }));
    // The last copy left the sideboard; the preview now shows the main-deck card.
    expect(await screen.findByRole('button', { name: 'Move one to sideboard' })).toBeOnTheScreen();
    expect(screen.getAllByDisplayValue('Blood Moon')).toHaveLength(1);
    expect(screen.queryByText(/^Sideboard \(/)).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Move one to sideboard' }));
    expect(await screen.findByText('Sideboard (1)')).toBeOnTheScreen();
    expect(screen.getAllByLabelText('1 Blood Moon')).toHaveLength(2);
    // The main deck still has a copy, so the preview stays there.
    expect(screen.getByRole('button', { name: 'Move one to sideboard' })).toBeOnTheScreen();
  });
});

describe('Creating the version', () => {
  test('saves the rows as the deck list text, copies the guide and opens the new version', async () => {
    const { user } = await openNewVersion();
    expect(screen.getByText('Copy sideboard guide')).toBeOnTheScreen();
    expect(screen.getByText('Start from the guide for v1.')).toBeOnTheScreen();
    await user.type(screen.getByPlaceholderText(/Post-ban update/), 'Post-ban update');
    await user.press(screen.getByRole('button', { name: 'More Lightning Bolt' }));
    await user.type(screen.getByPlaceholderText('Add a sideboard card'), 'Wear // Tear');
    await user.press(screen.getByRole('button', { name: 'Create version' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/2'));

    const version = await getVersion(database() as never, 2);
    expect(version).toMatchObject({ deck_id: 1, version_number: 1, minor_number: 1, label: 'Post-ban update', moxfield_url: '' });
    expect(version?.decklist).toBe('5 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Blood Moon\n1 Wear // Tear');
    const copied = await listGuideEntries(database() as never, 2);
    expect(copied.map((g) => g.opponent_deck)).toEqual(['Amulet Titan', 'Eldrazi Tron']);
    expect(copied[0]).toMatchObject({ cards_in: '+2 Blood Moon', cards_out: '-2 Lightning Bolt' });
    // The original plans are untouched.
    expect(await listGuideEntries(database() as never, 1)).toHaveLength(2);
    expect(await screen.findByText('Deck list · 25 + 3')).toBeOnTheScreen();
  });

  test('a Major version is numbered v2 and the guide is not copied when the switch is off', async () => {
    const { user } = await openNewVersion();
    await user.press(screen.getByRole('button', { name: 'Major · v2' }));
    fireEvent(screen.getByRole('switch'), 'valueChange', false);
    await user.press(screen.getByRole('button', { name: 'Create version' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/2'));
    expect(await getVersion(database() as never, 2)).toMatchObject({ version_number: 2, minor_number: 0, decklist: LIST });
    expect(await listGuideEntries(database() as never, 2)).toHaveLength(0);
    expect(await screen.findByText('No sideboard plans yet')).toBeOnTheScreen();
  });

  test('without a previous guide the switch is off and says so', async () => {
    await openNewVersion(async (db) => {
      await createDeck(db, boros, { label: '', moxfield_url: '', decklist: LIST, notes: '' });
    });
    expect(screen.getByText('The previous version has no guide yet.')).toBeOnTheScreen();
    expect(screen.getByRole('switch')).toBeDisabled();
  });

  test('a link that is not a URL is refused and nothing is saved', async () => {
    const { user } = await openNewVersion();
    await user.type(screen.getByPlaceholderText('https://moxfield.com/decks/…'), 'not a link');
    await user.press(screen.getByRole('button', { name: 'Create version' }));
    expect(await screen.findByText('That does not look like a link.')).toBeOnTheScreen();
    expect(await listVersions(database() as never, 1)).toHaveLength(1);
  });
});

describe('Edit version modal', () => {
  test('starts with the version\u2019s label, link, list and notes and saves the changes', async () => {
    const { user } = await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: 'RCQ list', moxfield_url: 'https://www.moxfield.com/decks/abc', decklist: LIST, notes: 'Lean' });
    });
    await screen.findByRole('button', { name: 'Open in Moxfield' });
    await user.press(screen.getAllByLabelText('Edit version')[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/edit'));
    const label = await screen.findByDisplayValue('RCQ list');
    expect(screen.getByDisplayValue('https://www.moxfield.com/decks/abc')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lean')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lightning Bolt')).toBeOnTheScreen();
    // No numbering choice or guide switch when editing.
    expect(screen.queryByText('Change')).toBeNull();
    expect(screen.queryByText(/This will be/)).toBeNull();
    expect(screen.queryByText('Copy sideboard guide')).toBeNull();

    await user.clear(label);
    await user.type(label, 'RCQ list, final');
    await user.press(screen.getByRole('button', { name: 'Fewer Mountain' }));
    await user.press(screen.getByRole('button', { name: 'Remove Blood Moon' }));
    await user.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1'));
    expect(await getVersion(database() as never, 1)).toMatchObject({ label: 'RCQ list, final', decklist: '4 Lightning Bolt\n19 Mountain', notes: 'Lean', moxfield_url: 'https://www.moxfield.com/decks/abc' });
    expect(await screen.findByText('Deck list · 23 + 0')).toBeOnTheScreen();
  });

  /** Answers every alert with its last button (Delete / OK). */
  function answerAlerts() {
    const { Alert } = require('react-native');
    return jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => buttons?.[buttons.length - 1]?.onPress?.());
  }

  // The delete flow ends with dismiss() + back(); under the test router that leaves later pushes in the
  // same file ignored, so it is the last test here.
  test('refuses to delete a version that has matches logged', async () => {
    const alert = answerAlerts();
    const { user } = await openApp('/deck/1/version/1', async (db) => {
      await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: LIST, notes: '' });
      await createMatch(db, 1, { version_id: 1, opponent_name: 'Alice', event: 'FNM', event_uid: 'e', opponent_deck: 'Amulet Titan', game_wins: 2, game_losses: 0, game_draws: 0, play_draw: '', notes: '', game1_notes: '', game2_notes: '', game3_notes: '', sideboarded: '', played_at: '2026-12-05' });
    });
    await screen.findByText(/24 cards/);
    await user.press(screen.getAllByLabelText('Edit version')[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/1/edit'));
    await user.press(await screen.findByRole('button', { name: 'Delete version' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Cannot delete', 'Matches are logged against this version. Move or delete those matches first.', expect.any(Array)));
    expect(await listVersions(database() as never, 1)).toHaveLength(1);
  });

  test('deletes a version that has no matches after confirming', async () => {
    const alert = answerAlerts();
    const { user } = await openApp('/deck/1/version/2', async (db) => {
      await createDeck(db, boros, { label: 'RCQ list', moxfield_url: '', decklist: LIST, notes: '' });
      await createVersion(db, 1, { label: 'Scratch', moxfield_url: '', decklist: '', notes: '' }, { kind: 'minor' });
      await createMatch(db, 1, { version_id: 1, opponent_name: 'Alice', event: 'FNM', event_uid: 'e', opponent_deck: 'Amulet Titan', game_wins: 2, game_losses: 0, game_draws: 0, play_draw: '', notes: '', game1_notes: '', game2_notes: '', game3_notes: '', sideboarded: '', played_at: '2026-12-05' });
    });
    await screen.findByText(/No deck list yet/);
    await user.press(screen.getAllByLabelText('Edit version')[0]);
    await waitFor(() => expect(screen).toHavePathname('/deck/1/version/2/edit'));
    await user.press(await screen.findByRole('button', { name: 'Delete version' }));
    await waitFor(async () => expect(await listVersions(database() as never, 1)).toHaveLength(1));
    expect(alert).toHaveBeenCalledWith('Delete v1.1?', 'Its sideboard guide is removed too.', expect.any(Array));
  });
});
