/**
 * The app's release history, newest first, as shown on the Version history
 * page. `APP_VERSION` must match `version` in app.json and package.json
 * (a unit test checks this), so bump all three together and add an entry
 * whenever something a user can see changes.
 */
export type Release = {
  /** Semantic version, e.g. "1.4.0". */
  version: string;
  /** ISO date (YYYY-MM-DD) the version was published. */
  date: string;
  /** One line that sums the release up. */
  title: string;
  /** What changed, in user terms, most important first. */
  notes: string[];
};

export const APP_VERSION = '1.5.3';

export const RELEASES: readonly Release[] = [
  {
    version: '1.5.3',
    date: '2026-12-16',
    title: 'One event per day',
    notes: [
      'Events are now things of their own rather than a name: FNM on two Fridays is two events with their own records, two leagues on one day stay apart, and a two-day tournament stays together.',
      'The match form says which event a match will join and offers the last week’s events to continue, with a New event choice for a second event of the same name on one day. Casual play keeps continuing the same casual event.',
      'Renaming an event moves only that event’s matches; others with the same name are untouched.',
      'Writing a sideboard plan shows how you actually sideboarded against that deck in earlier matches, with a Use button to copy a past plan into the lists, and folds out the notes you took in those matches.',
      'A version page lists the decks it has faced without a sideboard plan, with your record against each; tap one to write the plan.',
    ],
  },
  {
    version: '1.5.2',
    date: '2026-12-15',
    title: 'No more endless spinner',
    notes: [
      'Opening the app right after an update could leave it on the loading spinner until you refreshed: the web app now keeps the previous version’s files until the page has reloaded, so an open page never loses the pieces it still needs.',
      'If start-up does stall, the app says so after a few seconds and offers a Reload button instead of spinning forever.',
      'A tab that stepped aside for a newer window now returns to the app by itself when that window closes.',
      'Taking the app over from another tab waits for that tab to let go of the database instead of failing with “no modification allowed”.',
    ],
  },
  {
    version: '1.5.1',
    date: '2026-12-14',
    title: 'A guard against wiping the account',
    notes: [
      'A sync that would delete most of what is in your account is refused and sync pauses: a device with stale copies of your decks, or decks deleted by mistake, can no longer wipe every other device. Account & sync offers to keep the account’s data or to go ahead.',
      'Deletions made on a device before it joins an account stay on that device instead of being applied to the account.',
      'The server keeps the contents of deleted rows, so a wipe that does get through can be undone.',
      'Sideboard plans show how many cards come in and go out, with a warning when the two differ.',
      'A sideboard plan can be duplicated for another matchup, from the guide list or while editing it.',
      'When logging a match against a deck that has no plan, borrow a similar matchup’s plan from any version of the deck.',
      'Previous notes against the opponent deck fold out in the match form.',
      'With an opponent named, the match form links to their MTGO results on MTGGoldfish.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-14',
    title: 'Events and a quicker way to log',
    notes: [
      'An Events tab groups your matches by tournament, league night or FNM: the record for the day, the decks you played, and everything you faced. Tap one for its matches and breakdowns, or rename it in one go.',
      'Every deck card has a Log match button, so a result is two taps from the Decks page.',
      'A new match starts with the event you logged under earlier today, so the rounds of one tournament need no retyping.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-14',
    title: 'Accounts, link codes and this page',
    notes: [
      'Sync now goes through one shared server: create an account with a passkey and every device signed in to it shares the same data.',
      'Add a phone or another computer with a one-time link code shown on a device that is already signed in; no passkey transfer needed.',
      'Each account has a row cap so one account cannot fill the shared database.',
      'GitHub sync has been removed. Export a backup from Backup & transfer if you still want a file copy.',
      'Colourless decks use an artifact brown instead of grey.',
      'A deck that has a key card but no picture fetches its art the next time the Decks list or the deck page opens.',
      'Home-screen shortcuts pick up the full-size logo.',
      'Version history (this page) lives in the Help section of the menu.',
      'The tabs along the bottom (or the side rail on a wide screen) stay in place while you are inside a deck, a player, the account or any other page; only the forms open on their own. The back button is still there.',
      'On Android, pressing the back button on the first page of the installed app no longer leaves an empty screen.',
      'A deck whose colours or key card were missing on one device (saved there by an older version of the app) is repaired by the next sync. Sync everything again from Account & sync if it was already synced.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-14',
    title: 'Colour identity, key cards and a shared menu',
    notes: [
      'Decks carry a colour identity (tap the pips) and a key card whose art becomes the deck picture; both fill in from Scryfall.',
      'Decks, players and opponent decks are ordered by when you last played them.',
      'Sideboarding is entered as card rows with Scryfall names, and the match form shows cards in and out.',
      'The phone header shows the app mark and a menu; the desktop side rail lists the same entries, including when sync last ran.',
      'Suggestion lists float above the form instead of pushing it around.',
      'Report an issue or suggestion straight from the menu.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-14',
    title: 'Works offline, installs on your phone, new look',
    notes: [
      'Install the web app on your home screen; it opens without a connection.',
      'Opening the app in a second tab hands the data over instead of failing.',
      'A responsive layout for phones, tablets and desktops, plus a new logo.',
      'The deck banner leads with the current version’s record; match history is paged.',
      'Deck stats are split by current version, and matches can be searched and filtered.',
      'An opponent deck page shows your history against it, and match notes are kept per game.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-13',
    title: 'Sync between devices',
    notes: [
      'Automatic sync between devices with row-level merging, so edits on two devices combine instead of overwriting each other.',
      'The app is published as a web app on GitHub Pages.',
      'Decks are created together with their first version, and versions can take minor numbers (v1.1).',
      'Format and archetype pickers on the deck form.',
      'While logging a match, earlier sideboarding against the same opponent deck is shown.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-13',
    title: 'First release',
    notes: [
      'Decks with numbered versions, a sideboard guide per version and match results with game scores.',
      'Date picker and play/draw tracking on every match.',
      'Analytics per deck and version: win rate, record by opponent deck, play versus draw.',
      'Backup to a file and restore on another device.',
    ],
  },
];

/** The newest release. */
export function latestRelease(): Release {
  return RELEASES[0];
}

/** "14 Dec 2026" for an ISO date; the raw string if it does not parse. */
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
