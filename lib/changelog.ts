/**
 * The app's release history, newest first, as shown on the Version history
 * page. `APP_VERSION` must match `version` in app.json and package.json
 * (a unit test checks this), so bump all three together.
 *
 * One release is one change: a feature, or a fix, and whatever belongs to
 * it. Unrelated changes never share a release, even on the same day; the
 * second one starts a new version. A new feature or a changed behaviour
 * bumps the minor version (1.4.0 → 1.5.0); a fix bumps the patch (1.5.1).
 * Notes are written for the user: what they can do or see now.
 */
export type Release = {
  /** Semantic version, e.g. "1.4.0". */
  version: string;
  /** ISO date (YYYY-MM-DD) the version was published. */
  date: string;
  /** One line that sums the change up. */
  title: string;
  /** What changed, in user terms, most important first. Everything here belongs to the one change. */
  notes: string[];
};

export const APP_VERSION = '1.47.1';

export const RELEASES: readonly Release[] = [
  {
    version: '1.47.1',
    date: '2026-12-18',
    title: 'Pasted foil cards keep their name',
    notes: ['A Moxfield export line with a foil marker, such as "1 Blood Moon (2XM) 108 *F*", pasted into the deck list editor now gives the card name alone instead of keeping the set, number and marker in it.'],
  },
  {
    version: '1.47.0',
    date: '2026-12-17',
    title: 'Move cards between main deck and sideboard',
    notes: ['While editing a deck list, the card popup in the visual view has a button that moves one copy to the sideboard or back to the main deck. When the last copy moves, the popup follows it.'],
  },
  {
    version: '1.46.0',
    date: '2026-12-17',
    title: 'New versions start from the last list',
    notes: ['A new version’s form starts with the previous version’s deck list already filled in, main deck and sideboard, so a few swaps are all that is left to do.'],
  },
  {
    version: '1.45.1',
    date: '2026-12-17',
    title: 'Chip rows scroll with the mouse',
    notes: ['Rows of chips (events, results, filters) scroll sideways with the mouse wheel on the web and show a scrollbar, so chips past the edge can be reached without a touch screen.'],
  },
  {
    version: '1.45.0',
    date: '2026-12-17',
    title: 'New event chip first',
    notes: ['When logging a match, the New event chip now comes before the recent events, so starting a second league with the same name on the same day is always one tap away.'],
  },
  {
    version: '1.44.2',
    date: '2026-12-17',
    title: 'New version opens again',
    notes: ['“New version” from a deck page opened the version page with “Version not found” instead of the form. It opens the form again.'],
  },
  {
    version: '1.44.1',
    date: '2026-12-17',
    title: 'Sideboard counts on the match form',
    notes: ['The Brought in and Took out lists when logging or editing a match show how many cards each holds, with a “3 in, 3 out” line under them that turns amber when the counts differ, as the guide’s lists do.'],
  },
  {
    version: '1.44.0',
    date: '2026-12-17',
    title: 'Searchable version history',
    notes: ['The Version history page has a search box that narrows the releases to those mentioning every word you type (in the version, title, date or notes), and shows ten releases a page with Previous and Next.'],
  },
  {
    version: '1.43.1',
    date: '2026-12-17',
    title: 'Count badge on the right',
    notes: ['The count badge on a visual list tile sits in the top right corner instead of the top left.'],
  },
  {
    version: '1.43.0',
    date: '2026-12-17',
    title: 'Visual list beside the rows',
    notes: ['When editing a deck list on a tablet or desktop, the visual list sits to the right of the card rows instead of under them, and the form uses the wider page. On a phone it stays underneath.'],
  },
  {
    version: '1.42.0',
    date: '2026-12-17',
    title: 'Visual list display options',
    notes: [
      'Two checkboxes above the visual deck list: “Each copy separately” draws every copy of a card as its own tile instead of one tile with a count, and “Card names” shows a name strip on each tile. Names are off unless you turn them on; a single tile carries a small count badge instead.',
      'Both choices are remembered on the device and apply wherever the visual list is shown, the editor included.',
    ],
  },
  {
    version: '1.41.0',
    date: '2026-12-17',
    title: 'Deck stats with the version details',
    notes: ['The card count, average mana value, format legality and companion check moved up to the version’s details card, so they are in view whether the list is shown visually or as text.'],
  },
  {
    version: '1.40.0',
    date: '2026-12-17',
    title: 'The visual list while editing',
    notes: [
      'The new-deck and version forms show the deck list visually under the card rows, in the same columns by mana value, updating as you type. Legality and the companion check show there too.',
      'Tap a card in it to see it large and add or remove a copy; the rows follow.',
    ],
  },
  {
    version: '1.39.0',
    date: '2026-12-17',
    title: 'Deck list laid out like MTGO',
    notes: [
      'The visual deck list is now columns by mana value, lands in their own column, with each card’s picture stacked under the one above and its name and count on a strip, as MTGO lays a deck out. The mana curve chart and the type sections are gone; the column headers carry the counts.',
      'Tap a card to see it large.',
    ],
  },
  {
    version: '1.38.1',
    date: '2026-12-17',
    title: 'No link nag when the list is in the app',
    notes: ['A version that has its deck list in the app no longer says it is missing a deck site link. The hint only shows when there is neither a list nor a link.'],
  },
  {
    version: '1.38.0',
    date: '2026-12-17',
    title: 'Card details fetched ahead of time',
    notes: [
      'The app fetches the cards of every deck list it holds in the background, at start-up and after a sync, so a list you have not opened on this device yet still shows its pictures, legality and companion check when offline.',
      'Nothing is fetched twice: only cards that are missing, or whose legality predates the last ban announcement, are asked for.',
    ],
  },
  {
    version: '1.37.0',
    date: '2026-12-17',
    title: 'Legality follows the Monday announcements',
    notes: [
      'Bans are announced on Mondays at 4pm UK time. Card legality is now refreshed from Scryfall the next time a list is opened after an announcement, instead of once a week from whenever it was first looked up.',
    ],
  },
  {
    version: '1.36.0',
    date: '2026-12-17',
    title: 'No prices',
    notes: ['The deck list no longer shows a price. Legality, types and pictures stay; card prices are not fetched or kept any more.'],
  },
  {
    version: '1.35.0',
    date: '2026-12-17',
    title: 'Companion check',
    notes: [
      'A companion in the sideboard is checked against the main deck. The version page and the list editor say whether it can be your companion and name the cards that break its rule.',
      'Gyruda, Jegantha, Kaheera, Keruga, Lurrus, Lutri, Obosh, Umori, Yorion and Zirda are covered; Yorion’s line says how many cards the deck still needs.',
    ],
  },
  {
    version: '1.34.0',
    date: '2026-12-17',
    title: 'A visual deck list',
    notes: [
      'A version’s page shows its list as card pictures grouped by type with a count on each, the mana curve, the average mana value and a rough price. Text shows the plain list.',
      'The list is checked against the deck’s format: banned and not-legal cards are named.',
      'Card details come from Scryfall the first time a list is opened with a connection and are kept on the device; prices and legality refresh after a week.',
    ],
  },
  {
    version: '1.33.0',
    date: '2026-12-17',
    title: 'Build the deck list in the app',
    notes: [
      'A version’s deck list is edited as card rows, main deck and sideboard apart, with counts and Scryfall card names as you type, instead of a text box.',
      'Each list shows its total and warns in amber when the main deck is short of the format’s minimum or the sideboard is over 15.',
      'Paste a list instead takes any text export and turns it into rows.',
    ],
  },
  {
    version: '1.32.0',
    date: '2026-12-17',
    title: 'Copy, download and register a deck list',
    notes: [
      'A version with a deck list has Copy list and Download .txt (Share on a phone), in the plain text Arena, MTGO and every deck site import.',
      'Registration sheet opens decklist.org with the main deck and sideboard filled in, ready to add your name and print for a tournament.',
    ],
  },
  {
    version: '1.31.1',
    date: '2026-12-16',
    title: 'Version played on the deck page’s events',
    notes: ['Each recent event on a deck’s page says which version of the deck you played there.'],
  },
  {
    version: '1.31.0',
    date: '2026-12-16',
    title: 'Recent events on the deck page',
    notes: ['A deck’s page lists the last five events you played it at, with the deck’s record at each; tap one to open the event.'],
  },
  {
    version: '1.30.0',
    date: '2026-12-16',
    title: 'Events with an identity of their own',
    notes: [
      'An event is no longer just a name: FNM on two Fridays is two events with their own records, two leagues on one day stay apart, and a two-day tournament stays together.',
      'The match form says which event a match will join and offers the week’s events to continue, with a New event choice for a second event of the same name on one day. Casual play keeps continuing the same casual event.',
      'Renaming an event moves only that event’s matches.',
    ],
  },
  {
    version: '1.29.0',
    date: '2026-12-16',
    title: 'Matchups played without a plan',
    notes: [
      'A version page lists the decks it has faced that have no sideboard plan, with your record against each; tap one to write the plan with the deck filled in.',
    ],
  },
  {
    version: '1.28.0',
    date: '2026-12-16',
    title: 'Previous notes while writing a plan',
    notes: ['The notes you took in earlier matches against the opponent deck fold out in the sideboard plan form, above the plan notes.'],
  },
  {
    version: '1.27.0',
    date: '2026-12-16',
    title: 'Past sideboarding while writing a plan',
    notes: [
      'Writing a sideboard plan shows how you actually sideboarded against that deck in earlier matches, with how often and the record, and a Use button copies a past plan into the lists.',
    ],
  },
  {
    version: '1.26.1',
    date: '2026-12-15',
    title: 'Taking over from another tab no longer fails',
    notes: ['Taking the app over from another tab waits for that tab to let go of the database instead of failing with “no modification allowed”.'],
  },
  {
    version: '1.26.0',
    date: '2026-12-15',
    title: 'A tab that stepped aside comes back by itself',
    notes: ['A tab that handed the app to a newer window returns to the app by itself when that window closes.'],
  },
  {
    version: '1.25.1',
    date: '2026-12-15',
    title: 'No more endless spinner',
    notes: [
      'Opening the app right after an update could leave it on the loading spinner until you refreshed: the web app now keeps the previous version’s files until the page has reloaded.',
      'If start-up does stall, the app says so after a few seconds and offers a Reload button.',
    ],
  },
  {
    version: '1.25.0',
    date: '2026-12-14',
    title: 'Look an opponent up on MTGGoldfish',
    notes: ['With an opponent named, the match form links to their Magic Online results on MTGGoldfish.'],
  },
  {
    version: '1.24.0',
    date: '2026-12-14',
    title: 'Matchup help on the match form',
    notes: [
      'When logging a match against a deck that has no sideboard plan, borrow a similar matchup’s plan from any version of the deck.',
      'Previous notes against the opponent deck fold out under its name.',
    ],
  },
  {
    version: '1.23.0',
    date: '2026-12-14',
    title: 'Sideboard plan totals and duplicating',
    notes: [
      'Sideboard plans show how many cards come in and go out, with a warning when the two differ.',
      'A plan can be duplicated for another matchup, from the guide list or while editing it.',
    ],
  },
  {
    version: '1.22.0',
    date: '2026-12-14',
    title: 'A guard against wiping the account',
    notes: [
      'A sync that would delete most of what is in your account is refused and sync pauses: a device with stale copies of your decks, or decks deleted by mistake, can no longer wipe every other device. Account & sync offers to keep the account’s data or to go ahead.',
      'Deletions made on a device before it joins an account stay on that device instead of being applied to the account.',
      'The server keeps the contents of deleted rows, so a wipe that does get through can be undone.',
    ],
  },
  {
    version: '1.21.0',
    date: '2026-12-14',
    title: 'Log a match from the deck card',
    notes: ['Every deck card has a Log match button, so a result is two taps from the Decks page.'],
  },
  {
    version: '1.20.0',
    date: '2026-12-14',
    title: 'Events',
    notes: [
      'An Events tab groups your matches by tournament, league night or FNM: the record, the decks you played, and everything you faced. Tap one for its matches and breakdowns, or rename it in one go.',
      'A new match starts with the event you logged under earlier today, so the rounds of one tournament need no retyping.',
    ],
  },
  {
    version: '1.19.3',
    date: '2026-12-14',
    title: 'Android back button on the first page',
    notes: ['On Android, pressing the back button on the first page of the installed app no longer leaves an empty screen.'],
  },
  {
    version: '1.19.2',
    date: '2026-12-14',
    title: 'Tabs stay in place on sub pages',
    notes: [
      'The tabs along the bottom (or the side rail on a wide screen) stay put while you are inside a deck, a player, the account or any other page; only the forms open on their own. The back button is still there.',
    ],
  },
  {
    version: '1.19.1',
    date: '2026-12-14',
    title: 'Decks repaired after a partial sync',
    notes: [
      'A deck whose colours or key card were missing on one device (saved there by an older version of the app) is repaired by the next sync. Account & sync has a button to sync everything again.',
    ],
  },
  {
    version: '1.19.0',
    date: '2026-12-14',
    title: 'Version history',
    notes: ['This page: every release and what changed, in the Help section of the menu.'],
  },
  {
    version: '1.18.1',
    date: '2026-12-14',
    title: 'Pictures and icons on phones',
    notes: [
      'A deck that has a key card but no picture fetches its art the next time the Decks list or the deck page opens.',
      'Home-screen shortcuts pick up the full-size logo.',
    ],
  },
  {
    version: '1.18.0',
    date: '2026-12-14',
    title: 'Link codes to add a device',
    notes: [
      'Add a phone or another computer with a one-time link code shown on a device that is already signed in; no passkey transfer needed.',
      'GitHub sync has been removed. Export a backup from Backup & transfer if you still want a file copy.',
    ],
  },
  {
    version: '1.17.1',
    date: '2026-12-14',
    title: 'Colourless decks in artifact brown',
    notes: ['Colourless decks use an artifact brown instead of grey.'],
  },
  {
    version: '1.17.0',
    date: '2026-12-14',
    title: 'Accounts on a shared sync server',
    notes: [
      'Sync goes through one shared server: create an account with a passkey and every device signed in to it shares the same data.',
      'Each account has a row cap so one account cannot fill the shared database.',
    ],
  },
  {
    version: '1.16.1',
    date: '2026-12-14',
    title: 'Suggestion lists stay on top',
    notes: ['Suggestion lists under a field are no longer painted over by what follows in the form.'],
  },
  {
    version: '1.16.0',
    date: '2026-12-14',
    title: 'Sideboarding as card rows',
    notes: ['Sideboarding is entered as card rows with Scryfall names, and the match form shows cards in and out.'],
  },
  {
    version: '1.15.0',
    date: '2026-12-14',
    title: 'One menu on phone and desktop',
    notes: [
      'The phone header shows the app mark and a menu; the desktop side rail lists the same entries, including when sync last ran.',
      'The sync pill sits at the bottom of the screen.',
    ],
  },
  {
    version: '1.14.1',
    date: '2026-12-14',
    title: 'Sync no longer fails on stale reads',
    notes: ['GitHub sync no longer fails when it is served a cached, out-of-date copy of the data.'],
  },
  {
    version: '1.14.0',
    date: '2026-12-14',
    title: 'Report an issue',
    notes: ['Report an issue or suggestion straight from the menu.'],
  },
  {
    version: '1.13.0',
    date: '2026-12-14',
    title: 'Colour identity and key cards',
    notes: [
      'Decks carry a colour identity (tap the pips) and a key card whose art becomes the deck picture; both fill in from Scryfall.',
      'Decks, players and opponent decks are ordered by when you last played them.',
    ],
  },
  {
    version: '1.12.0',
    date: '2026-12-14',
    title: 'Paged match history',
    notes: ['A deck’s match history is paged instead of one long list.'],
  },
  {
    version: '1.11.0',
    date: '2026-12-14',
    title: 'New look',
    notes: [
      'A responsive layout for phones, tablets and desktops, and a new logo.',
      'The deck banner leads with the current version’s record.',
    ],
  },
  {
    version: '1.10.1',
    date: '2026-12-14',
    title: 'A second tab hands the data over',
    notes: ['Opening the app in a second tab hands the data over instead of failing.'],
  },
  {
    version: '1.10.0',
    date: '2026-12-14',
    title: 'Works offline, installs on your phone',
    notes: ['Install the web app on your home screen; it opens without a connection.'],
  },
  {
    version: '1.9.0',
    date: '2026-12-14',
    title: 'Stats by current version, match search',
    notes: ['Deck stats are split by current version, and matches can be searched and filtered.'],
  },
  {
    version: '1.8.0',
    date: '2026-12-14',
    title: 'Opponent deck pages and notes per game',
    notes: ['An opponent deck page shows your history against it, and match notes are kept per game.'],
  },
  {
    version: '1.7.0',
    date: '2026-12-13',
    title: 'Past sideboarding while logging',
    notes: ['While logging a match, earlier sideboarding against the same opponent deck is shown.'],
  },
  {
    version: '1.6.1',
    date: '2026-12-13',
    title: 'Suggestions float over the form',
    notes: ['Suggestion lists float above the form instead of pushing it around.'],
  },
  {
    version: '1.6.0',
    date: '2026-12-13',
    title: 'Decks start with their first version',
    notes: ['Decks are created together with their first version, and versions can take minor numbers (v1.1).'],
  },
  {
    version: '1.5.0',
    date: '2026-12-13',
    title: 'Format and archetype',
    notes: ['Format and archetype pickers on the deck form.'],
  },
  {
    version: '1.4.0',
    date: '2026-12-13',
    title: 'Published as a web app',
    notes: ['The app is published as a web app on GitHub Pages.'],
  },
  {
    version: '1.3.0',
    date: '2026-12-13',
    title: 'Sync between devices',
    notes: ['Automatic sync between devices through GitHub, with row-level merging so edits on two devices combine instead of overwriting each other.'],
  },
  {
    version: '1.2.0',
    date: '2026-12-13',
    title: 'Backup to a file',
    notes: ['Export a backup file and restore it on another device.'],
  },
  {
    version: '1.1.0',
    date: '2026-12-13',
    title: 'Date picker and play/draw',
    notes: ['A date picker and play/draw tracking on every match, with play versus draw in the analytics.'],
  },
  {
    version: '1.0.0',
    date: '2026-12-13',
    title: 'First release',
    notes: [
      'Decks with numbered versions, a sideboard guide per version and match results with game scores.',
      'Analytics per deck and version: win rate and record by opponent deck.',
    ],
  },
];

/** The newest release. */
export function latestRelease(): Release {
  return RELEASES[0];
}

/** "14 Dec 2026" for an ISO date; the raw string if it does not parse. */
/**
 * Releases whose version, title, notes or date mention every word of the
 * query, case ignored; an empty query matches all. Order is kept.
 */
export function searchReleases(releases: readonly Release[], query: string): Release[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) return [...releases];
  return releases.filter((r) => {
    const haystack = [r.version, r.title, r.date, formatReleaseDate(r.date), ...r.notes].join('\n').toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

export function formatReleaseDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[Number(m[2]) - 1];
  if (!month) return iso;
  return `${Number(m[3])} ${month} ${m[1]}`;
}

/** Numeric comparison of "a.b.c" strings: negative when `a` is older than `b`. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
