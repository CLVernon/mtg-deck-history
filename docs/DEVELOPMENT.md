# Development notes

How the app is built and how to work on it. For what the app does and how to
use it, see the [README](../README.md).

The app is built with [Expo](https://expo.dev) (React Native + TypeScript),
[Expo Router](https://docs.expo.dev/router/introduction/) and a local
[SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) database. On the
web, SQLite runs as WebAssembly on top of the browser's private file system.

## Sync

The background controller (`lib/syncManager.ts`) runs the account sync;
`lib/syncStore.ts` holds the session and this device's cursor. GitHub file
sync was removed in December 2026; its settings keys are cleared on launch.

- **Account** (`lib/cloudSync.ts`, `lib/account.ts`, `lib/passkey*.ts`,
  `worker/`): one Cloudflare Worker and D1 database shared by every user,
  at `SYNC_SERVER_URL` in `constants/app.ts`. Users sign in with a passkey
  (WebAuthn through `@simplewebauthn`); the Worker issues an HMAC-signed
  session token (`SESSION_SECRET`, valid a year) that it verifies without a
  database read. Rows live in one generic table keyed by
  (user_id, kind, uid) with `updated_at`, `deleted`, `payload` JSON, a
  per-user `seq` and the writing device. A sync is a single `POST /sync`:
  the device sends rows stamped after its last push and receives rows with
  `seq` above its cursor written by other devices, then merges them with
  the rules below. The server applies pushes with last-writer-wins on
  `updated_at`, tombstones winning ties. After a backup import the next
  sync pushes every row; "Sync everything again" also resets the cursor so
  the whole account is pulled and merged.

  Wipe guard: a push whose tombstones, together with the tombstones the
  same device wrote in the last 15 minutes (`WIPE_WINDOW_MS`), would delete
  at least `WIPE_MIN_ROWS` (5) live rows and at least half of what the
  account had at the start of the window is refused with 409 unless the
  request carries `force: true`. The window matters because decks deleted
  one after another reach the server as separate pushes. Only a push with
  tombstones pays for the check: one primary-key read per tombstone (in
  batches), one indexed count of the device's recent tombstones
  (`rows_user_deleted_at`) and one read of `users.live_count`, which
  triggers keep (migration 0004). Tombstones that match no live row
  (already applied, or older than the server's copy, as in a full re-push)
  do not count. The client treats 409 like 401/413 (no retry) and the
  account screen offers two ways out: "Keep the account's data" calls
  `POST /restore { device }`, which undeletes the device's tombstones of
  the window (re-stamped now, `seq` bumped past every cursor, device
  cleared so every device pulls them), then clears local tombstones and
  merges a `/snapshot` into the device (`keepAccountData` in
  `lib/syncManager.ts`; a pull would not do, since the server never sends a
  device its own rows); "Delete them from the account too" syncs with
  `force` and keeps forcing for 15 minutes (`forceUntil` in the sync meta)
  so the next small deletion is not refused by the same window. The client
  also clears its `tombstones` table when it creates, signs in to or links
  an account, so deletions made while signed out never reach the account.

  A deletion keeps the row's last `payload` on the server (the upsert only
  flips `deleted`; `/sync` and `/snapshot` send `{}` for deleted rows), so a
  wipe that gets through can be undone by hand with the same statement
  `/restore` uses, without its device and time limits: `UPDATE rows SET
  deleted = 0, updated_at = <now>, payload = json_set(payload,
  '$.updated_at', <now>), seq = seq + <max seq>, device = '' WHERE user_id
  = ? AND deleted = 1 AND ...`. A stamp newer than the devices' tombstones
  brings the rows back through the normal merge and the `seq` bump puts
  them past every device's cursor. D1 Time Travel (`npx wrangler d1
  time-travel info --timestamp=...` then `restore`) is the fallback, at the
  cost of every other account's writes since that point.

  Free-tier budget: a sync that finds nothing new costs one Worker request
  and one index probe; a change costs one row write per row. The client
  debounces edits for 5 s and re-pulls on foreground at most once a minute.
  A rejected session (401), deleted account (404), refused wipe (409) or
  full account (413) stops the retry loop.

  Row cap: `users.row_count` is kept by INSERT/DELETE triggers on `rows`
  (an upsert that only updates fires neither), so the cap (`MAX_ROWS` var,
  default 25,000 rows including tombstones) costs one primary-key read.
  The upsert refuses a new row for a full account but still updates
  existing ones; a push that ends at the cap answers 413. `/replace` drops
  tombstones older than 90 days, which is how a full account shrinks.

  Hosting your own: in `worker/`, `npx wrangler d1 create`, paste the id
  into `wrangler.toml`, set `ORIGINS` there to where you serve the app,
  `npm run migrate`, `npx wrangler secret put SESSION_SECRET` (any long
  random string; changing it signs everyone out) and `npm run deploy`, then
  point `SYNC_SERVER_URL` at the Worker. Passkeys are bound to the hostname
  of the app's origin, so `ORIGINS` must list every address the app is
  served from.
- **Link codes**: a signed-in device asks `POST /link/code` for an
  8-character one-time code (alphabet without 0/O/1/I, 10-minute expiry,
  one live code per account, stored in `challenges`); `POST /auth/link`
  from any origin redeems it for a session. This is how a device without a
  usable passkey joins, including the native builds, which have no passkey
  support yet (`lib/passkey.ts` is the stub; `lib/passkey.web.ts` is real).

## How merging works

Every deck, version, sideboard plan and match carries a device-independent id
and a last-modified timestamp, and deleting one leaves a tombstone. A sync
receives the rows other devices wrote, merges them with the local database
(`lib/merge.ts`, the same code that merges an imported backup) and writes
the result back locally:

- a row only one side knows about is added;
- a row both sides have keeps whichever copy was edited most recently;
- a row deleted on one side is deleted on the other, unless it was edited
  after the deletion, in which case the edit wins;
- two versions of the same deck created separately with the same number are
  kept: the later one becomes the next point release (v2 and v2 → v2 and v2.1).

The server applies each pushed row with the same rule (newest `updated_at`
wins, a tombstone wins a tie), so two devices pushing at once never
overwrite each other. Two copies with the same `updated_at` but different
content (a row imported by an app version that did not know some of its
fields yet) merge to the fuller copy, re-stamped with the merge time so the
other devices and the server adopt it. If something still goes wrong, the
account screen can sync everything again (full push and full pull, merged)
or replace either side with the other outright.

## Layout

The app is responsive rather than just stretched. Phones get a single column
with a bottom tab bar. From about 700 points the deck list and the opponent
and player lists become grids and stat tiles sit four across. From 1024
points the tab bar becomes a side rail with shortcuts to backup and sync,
pages get a title bar, and the deck, version, player and opponent-deck pages
lay their lists next to their stats. The tab bar or rail stays in place on
every page except the modal forms: each tab is its own stack (Expo Router
shared routes, `app/(tabs)/(decks,players,opponents,events)/`), so a deck opened
from Players stays in the Players tab and its back button returns there. The
installed web app also keeps a guard entry at the bottom of the browser
history (`lib/backGuard.web.ts`) so the Android back button on the first
page leaves the app on screen instead of stepping out to an empty page.
The deck, version, player and opponent-deck pages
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
  (tabs)/                  Four tabs, each a stack: (decks), (players), (opponents), (events)
    (decks,players,opponents,events)/  One stack layout shared by all four tabs, holding every
                           non-modal page so the tab bar / side rail stays while you are in one:
      deck/[deckId]/       Deck overview, matches, analytics, version detail, match detail
      player/[name].tsx    Player analytics
      opponent-deck/[name].tsx  Opponent deck analytics
      event/[name].tsx     Event record, matches and breakdowns; rename
      account, backup, changelog
  deck/                    Root-level modals: new deck, edit deck, new / edit version,
                           sideboard plans, log match
components/                UI primitives, forms, stats widgets, side rail, deck card and hero
hooks/useFocusedQuery.ts   Re-runs a DB query whenever a screen gains focus
hooks/useBreakpoint.ts     Current window size class (compact / medium / wide)
hooks/useKeyCardArt.ts     Runs the key-card art backfill for a screen's decks and reloads it when art was saved
hooks/useCardData.ts       Card data for a list of names: the local cache first, then lib/cardCache.ts for the rest
lib/cardCache.ts           The fetch-and-store loop (Scryfall's collection endpoint, 75 names a request, a pause between requests) and `warmCardCache`, which fills the cache for every deck list on the device; `components/CardCacheWarmer.tsx` runs it at start-up and after a sync or import
lib/layout.ts              Breakpoints and grid column maths (unit tested)
lib/accent.ts              Per-deck accent colour from the deck name (unit tested)
lib/db.ts                  SQLite schema and migrations
lib/repo.ts                All database reads and writes
lib/analytics.ts           Pure win-rate / grouping / form helpers (unit tested)
lib/backup.ts              JSON backup export, validation and import (unit tested)
lib/merge.ts               Row-level merge of two backups (unit tested)
components/Overlay.tsx     Screen-level floating layer; autocomplete lists render here, anchored to their field
lib/cloudSync.ts           Sync server client, row/backup conversion, change selection (unit tested)
lib/account.ts             Create account / sign in / link code / add passkey against the sync server
lib/passkey.web.ts         WebAuthn via @simplewebauthn/browser; passkey.ts is the native stub
worker/                    The shared Cloudflare Worker (accounts, passkeys, rows) and D1 migrations
lib/syncManager.ts         Automatic sync: debounce, foreground, status, merge + push
lib/syncStore.ts           Sync settings and last-synced state (token in SecureStore)
tests/routes.test.ts       Builds the route tree from app/ with Expo Router's own functions and checks every modal href resolves to its modal from inside the tabs (a directory-index page in the tabs group can otherwise swallow a root modal's static segment)
lib/preferences.ts         Display preferences kept on the device through the settings store (visual list tile mode, name strips), with a change bus so every `useBoolPreference` (hooks/usePreference.ts) stays in step; not synced
lib/changes.ts             In-app change events that trigger sync and screen reloads
lib/deckOptions.ts         Built-in format and archetype choices for the deck form
lib/mana.ts                Colour identity letters, names (Boros, Grixis…) and swatches (unit tested)
lib/scryfall.ts            Key-card name suggestions and art lookup on Scryfall (parser unit tested)
lib/keyCardArt.ts          Fills in missing key-card art for decks that arrived without it (unit tested)
lib/events.ts              Events by id: `event_uid` on each match (legacy rows: name + day, casual by name), grouping, which event a new match joins, day formatting (unit tested)
lib/cardData.ts            Scryfall card data as the app keeps it (parsing, matching a collection answer to the names asked for), cached in the local `cards` table, which is not synced or backed up; a row is stale once a Monday 18:00 UK ban announcement has passed since it was fetched (unit tested)
lib/deckStats.ts           Type groups, MTGO-style columns by mana value, mana curve and legality of a list from card data (unit tested)
lib/companion.ts           Finds companions in a sideboard and checks each one's rule against the main deck from card data; unknown cards count as unchecked (unit tested)
lib/deckRules.ts           Deck size per format and the totals line under each list (unit tested)
lib/decklistExport.ts      Deck list as plain text, file name, decklist.org registration-sheet link (unit tested)
lib/files.ts               Clipboard and save/share a text file (web download, native share sheet)
lib/changelog.ts           Release notes shown on the Version history page, one change per version (feature: minor bump, fix: patch); APP_VERSION must match app.json (unit tested)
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
browser's storage, so sign in to an account straight away to keep it safe and
shared with other devices. For a store-style native build use EAS (above).

The worker is cache-first for files and network-first (4 s, then the
precached shell) for navigations. Each build gets its own cache, named by a
hash of the file list, and the precached shell is never replaced by a live
one, so a cache always holds a shell and the hashed files it names. On
activation the new worker deletes every version cache except its own and
its predecessor's (recorded at install in a small meta cache): the export is
split into route chunks plus the SQLite worker and wasm, which a page loads
lazily, and after a deploy the previous build's files are gone from GitHub
Pages, so a page still running the old build needs its cache until it
reloads. Before this, a page could hang on the start-up spinner when a
lazily loaded file was in neither cache nor server. `LaunchWatchdog` is the
spinner shown while fonts, the gate and the SQLite provider come up: after
8 s it offers a reload, and `DatabaseGate` shows any open error instead of
leaving the spinner running.

The web database can only be open in one place at a time (it holds exclusive
file handles, and Chrome on Android shares storage between a tab and the
installed app). The most recently opened tab or window wins: the other one is
sent to a small hand-off page with a button to take it back, so you never see
a raw "no modification allowed" error. The hand-off page also queues a plain
(non-stealing) request for the same Web Lock, so it returns to the app on
its own when the winning window closes and releases it.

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
and, once signed in, in the sync server's database.

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # node --test on lib/: pure logic, plus the schema, migrations and every repo query on Node's own SQLite
npm run test:ui     # jest: the real screens rendered with React Native Testing Library on an in-memory database
npm run check       # all four
```

### Tests

Two harnesses, both run by `npm run check` and by the Pages workflow:

- **`tests/*.test.ts`** (`node --test`, no build step): one file per `lib/`
  module. `tests/sqlite.ts` implements the part of expo-sqlite's
  `SQLiteDatabase` the app uses on Node's built-in `node:sqlite`, so
  `tests/db.test.ts` runs the real migrations (from a v1 database forward)
  and `tests/repo.test.ts` runs every query in `lib/repo.ts` against the
  real schema.
- **`tests/ui/*.test.tsx`** (Jest with the `jest-expo` preset and
  `@testing-library/react-native`): `tests/ui/harness.tsx` renders the
  whole app from `app/` through `expo-router/testing-library` at a URL,
  after a seed callback has inserted rows with `lib/repo.ts` functions.
  `expo-sqlite` is mapped to `tests/ui/mocks/expo-sqlite.tsx`, whose
  provider opens a fresh in-memory database and runs the migrations;
  `global.fetch` is a stub (Scryfall answers with no cards unless a test
  gives it some); `setWindowWidth(390 | 1440)` picks the phone or desktop
  layout. Tests press buttons, type into fields and assert what is on the
  screen, where the router went and what reached the database, so a
  screen that loses a line or a route that stops resolving fails a test.
  The preset renders as iOS, so web-only code (the one-tab lock, wheel
  scrolling, file download) is not covered here; check it in a browser.

Every user-visible behaviour should have a UI test; every `lib/` function a
unit test. When a feature changes, change its test in the same commit.

## Data model

```
decks 1──* deck_versions 1──* sideboard_guide_entries
  │               │
  └───────* matches ┘        (a match references its deck and the version played)
```

Every row also has a `uid` (shared across devices) and `updated_at`; a
`tombstones` table records deletions so they sync. Schema changes go in
`lib/db.ts` as a new numbered migration block.
