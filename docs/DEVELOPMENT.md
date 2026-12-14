# Development notes

How the app is built and how to work on it. For what the app does and how to
use it, see the [README](../README.md).

The app is built with [Expo](https://expo.dev) (React Native + TypeScript),
[Expo Router](https://docs.expo.dev/router/introduction/) and a local
[SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) database. On the
web, SQLite runs as WebAssembly on top of the browser's private file system.

## Sync providers

Two providers share the same merge rules and background controller
(`lib/syncManager.ts`); `lib/syncStore.ts` keeps exactly one connected.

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
  `updated_at`, tombstones winning ties. After a backup import, or on
  request, the next sync pushes every row.

  Free-tier budget: a sync that finds nothing new costs one Worker request
  and one index probe; a change costs one row write per row. The client
  debounces edits for 5 s and re-pulls on foreground at most once a minute.
  A rejected session (401), deleted account (404) or full account (413)
  stops the retry loop.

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
- **GitHub** (`lib/githubSync.ts`): the whole backup as one file in a
  private repository, described next.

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

GitHub answers contents-API reads with `Cache-Control: max-age=60`, so a
browser (or iOS's URL cache) would otherwise hand back the file as it was
before the app's own push, complete with the old sha, and the next write
would be refused with 409. Every read therefore uses `cache: 'no-store'` and
a unique `nocache` query parameter. A refused write is retried within the
same run after a short pause, and a background run that still fails is
retried later with a growing delay (30 s, 1, 2, then 5 minutes) until one
succeeds.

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
components/Overlay.tsx     Screen-level floating layer; autocomplete lists render here, anchored to their field
lib/cloudSync.ts           Sync server client, row/backup conversion, change selection (unit tested)
lib/account.ts             Create account / sign in / add passkey against the sync server
lib/passkey.web.ts         WebAuthn via @simplewebauthn/browser; passkey.ts is the native stub
worker/                    The shared Cloudflare Worker (accounts, passkeys, rows) and D1 migrations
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
