# MTG Deck History

A mobile app for tracking a competitive Magic: The Gathering journey. Built with
[Expo](https://expo.dev) (React Native + TypeScript), [Expo Router](https://docs.expo.dev/router/introduction/)
and a local [SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) database.
Everything is stored on the device; no account or server is required.

## What it does

- **Decks** – the top level. Each deck has a name, format and archetype
  (both offered from a built-in list plus anything you have used before),
  a colour identity (W/U/B/R/G pips, or colourless) and a key card. The key
  card is looked up on Scryfall as you type: its art becomes the deck's
  picture in the list and the banner on its page, and its colour identity
  fills in the deck's if you have not picked one. Decks without an identity
  get a stable colour from their name instead. The deck list is ordered by
  most recently played and shows each deck's record with its *current*
  version; the deck page leads with the same and keeps an all-time section
  below.
- **Version history** – a deck is created together with its starting list
  (v1). Each later version is a *minor* change (v1 → v1.1 → v1.2, a few card
  swaps) or a *major* one (→ v2, a new build). A version holds a Moxfield (or
  any other deck builder) link, an optional pasted text deck list, a label
  such as "post-ban update", and notes. There is no deck builder on purpose;
  link to the tool you already use.
- **Sideboard guide per version** – one plan per opponent deck with cards in,
  cards out and notes. Creating a new version can copy the previous version's
  guide as a starting point.
- **Match results** – logged against a deck version with date (native date
  picker), opponent name, event, opponent deck, game wins / losses / draws,
  whether game 1 was on the play or the draw, what was sideboarded, notes
  per game (1, 2 and 3) plus overall match notes. Typing an opponent's name
  shows the decks they have played before, with your record against each, as
  one-tap chips. The form is meant to be open during the match: once the
  opponent deck is typed it shows the sideboard guide entry for that version
  and how this deck was sideboarded against that archetype before (grouped
  into distinct plans with their record, last date, version, and whether
  they match the guide), each with a one-tap "Use" button.
- **Autocomplete** – event, opponent name and opponent deck fields suggest
  previous entries (most recently used first) so names stay consistent.
- **Deck overview** – record tiles for the current version and for all
  versions, recent form, and the version list.
- **Match search and filters** – free-text search across opponent, deck,
  event, notes and sideboarding, plus filters by version, result, play/draw,
  event and opponent deck, with the record of whatever is selected.
- **Deck analytics** – match and game win rates, recent form, current streak,
  play vs draw, and breakdowns by version, opponent deck, event and opponent.
  Filter to any single version.
- **Player analytics** – record against each opponent, by their deck, by your
  deck, by event, with full match history.
- **Opponent deck analytics** – record against each archetype, by your deck and
  deck version, by pilot, plus every sideboard plan you have written for it.

- **GitHub sync** – keep the data in a private GitHub repository and use the
  app on several devices. Connect each device with a fine-grained personal
  access token (Contents: read and write on that one repository). From then on
  every device pushes automatically a few seconds after each change and syncs
  again whenever the app is opened; a banner on the Decks tab shows when a sync
  is running or has failed. When two devices have both changed, their data is
  merged row by row rather than one side overwriting the other (see
  *How merging works*). The token is kept in the device keychain. Everything
  works offline: changes queue on the device, the Decks tab says so, and
  they sync by themselves as soon as a connection is back.
- **Backup & transfer** (icon on the Decks tab) – export everything as one JSON
  file and share it (AirDrop, iCloud Drive, Google Drive, email…), then import
  it on another device. Import replaces that device's data after confirmation.

Win rates exclude draws. Match outcome is derived from game counts (more wins
than losses is a match win).

## How merging works

Every deck, version, sideboard plan and match carries a device-independent id
and a last-modified timestamp, and deleting one leaves a tombstone. A sync
downloads the repository file, merges it with the local database and, if the
result differs from either side, writes it back locally and pushes it:

- a row only one side knows about is added;
- a row both sides have keeps whichever copy was edited most recently;
- a row deleted on one side is deleted on the other, unless it was edited
  after the deletion, in which case the edit wins;
- two versions of the same deck created separately with the same number are
  kept: the later one becomes the next point release (v2 and v2 → v2 and v2.1).

Pushes use the file's blob sha, so two devices pushing at the same moment
cannot overwrite each other; the loser re-merges and pushes again. If
something still goes wrong, the GitHub sync screen can replace either side
with the other outright.

Found a bug or want something added? The **Report an issue or suggestion**
link (in the side rail on wide screens, at the bottom of the Decks tab on
phones) opens this repository's issues page.

## Layout

The app is responsive rather than just stretched. Phones get a single column
with a bottom tab bar. From about 700 points the deck list and the opponent
and player lists become grids and stat tiles sit four across. From 1024
points the tab bar becomes a side rail with shortcuts to backup and sync,
pages get a title bar, and the deck, version, player and opponent-deck pages
lay their lists next to their stats; the match form puts sideboarding and
notes beside the result. Each deck has an accent colour derived from its
name, used for its card and the banner on its page. The breakpoints live in
`lib/layout.ts` and the containers (`Screen`, `Grid`, `Split`, `PageHeader`)
in `components/ui.tsx`.

## Project layout

```
app.config.ts              Adds the optional web base path to app.json
assets/logo/               Logo source (SVG): the five-colour ring around a results card
public/                    Web template (manifest, icons, service worker registration)
scripts/build-sw.mjs       Fills %BASE_URL% and writes the offline service worker
app/                       Expo Router screens (file = route)
  (tabs)/                  Decks · Players · Opponent decks
  deck/[deckId]/           Deck overview, edit, matches, analytics
    version/               New version, version detail, edit, sideboard guide
    match/                 Log / edit match
  player/[name].tsx        Player analytics
  opponent-deck/[name].tsx Opponent deck analytics
components/                UI primitives, forms, stats widgets, side rail, deck card and hero
hooks/useFocusedQuery.ts   Re-runs a DB query whenever a screen gains focus
hooks/useBreakpoint.ts     Current window size class (compact / medium / wide)
lib/layout.ts              Breakpoints and grid column maths (unit tested)
lib/accent.ts              Per-deck accent colour from the deck name (unit tested)
lib/db.ts                  SQLite schema and migrations
lib/repo.ts                All database reads and writes
lib/analytics.ts           Pure win-rate / grouping / form helpers (unit tested)
lib/backup.ts              JSON backup export, validation and import (unit tested)
lib/merge.ts               Row-level merge of two backups (unit tested)
lib/githubSync.ts          GitHub contents-API client, sync planning and hashing (unit tested)
lib/syncManager.ts         Automatic sync: debounce, foreground, status, merge + push
lib/syncStore.ts           Sync settings and last-synced state (token in SecureStore)
lib/changes.ts             In-app change events that trigger sync and screen reloads
lib/base64.ts              UTF-8 safe base64 for the GitHub API (unit tested)
lib/deckOptions.ts         Built-in format and archetype choices for the deck form
lib/mana.ts                Colour identity letters, names (Boros, Grixis…) and swatches (unit tested)
lib/scryfall.ts            Key-card name suggestions and art lookup on Scryfall (parser unit tested)
lib/versions.ts            Version naming (v1, v1.1) and next-number rules (unit tested)
lib/sideboarding.ts        Groups earlier sideboarding into distinct plans for the match form (unit tested)
lib/matchFilter.ts         Match search and filter rules (unit tested)
lib/paging.ts              Page maths for the deck page's match history (unit tested)
lib/network.ts             Tells a lost connection from a server error (unit tested)
lib/links.ts               Deck link normalisation and text deck-list parsing
tests/                     Node test runner tests for lib/
```

## Running it

```bash
npm install
npx expo start          # then press i / a, or scan the QR code with Expo Go
```

`expo-sqlite` is included in Expo Go, so no development build is needed to try it.
For a store build use [EAS Build](https://docs.expo.dev/build/introduction/):

```bash
npx eas-cli@latest build --platform ios
npx eas-cli@latest build --platform android
```

The app also runs on the web (`npx expo start --web`) using SQLite compiled to
WebAssembly; `metro.config.js` contains the required `.wasm` asset and
cross-origin isolation header settings.

### Installing on a phone

Open the GitHub Pages site on the phone and use **Add to Home Screen** (Safari
share menu on iPhone, Chrome menu on Android). It installs with its own icon,
opens full screen, and keeps working with no signal: `public/index.html`
links a web app manifest and `scripts/build-sw.mjs` writes a service worker
after each export that caches the whole app shell. Data lives in that
browser's storage, so connect GitHub sync straight away to keep it safe and
shared with other devices. For a store-style native build use EAS (above).

The web database can only be open in one place at a time (it holds exclusive
file handles, and Chrome on Android shares storage between a tab and the
installed app). The most recently opened tab or window wins: the other one is
sent to a small hand-off page with a button to take it back, so you never see
a raw "no modification allowed" error.

### GitHub Pages

`.github/workflows/deploy-pages.yml` builds the web app and publishes it to
GitHub Pages on every push to `main`. One-time setup: in the repository's
**Settings → Pages**, set *Source* to **GitHub Actions**. The site is then
served at `https://<owner>.github.io/<repo>/`.

The workflow sets `EXPO_WEB_BASE_URL=/<repo>` so bundle and asset URLs carry
the project-site prefix (`app.config.ts` turns it into Expo's
`experiments.baseUrl`, and `scripts/build-sw.mjs` fills the same value into
the `%BASE_URL%` placeholders of `public/index.html`); leave it unset for
local development or a site served from a domain root. The web output is
`single` (one `index.html`, copied to `404.html`) so that refreshing or
deep-linking to any route loads the app. `npm run web:build` produces the
same output locally in `dist/`.

The Pages site only hosts the app code. Data stays in the browser's own storage
and, if GitHub sync is connected, in the private repository you choose.

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # node --test on lib/ (analytics, backup, base64, github sync, layout + accents, links, mana + scryfall, match filter, merge, paging, sideboarding, versions)
npm run check       # all three
```

## Data model

```
decks 1──* deck_versions 1──* sideboard_guide_entries
  │               │
  └───────* matches ┘        (a match references its deck and the version played)
```

Every row also has a `uid` (shared across devices) and `updated_at`; a
`tombstones` table records deletions so they sync. Schema changes go in
`lib/db.ts` as a new numbered migration block.
