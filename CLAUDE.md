# CLAUDE.md

Guidance for Claude Code when working in this repository. Also read
`AGENTS.md` (Expo conventions: versioned docs, `npx expo install`, Expo
Router, never hand-edit `ios/` or `android/`).

## What this is

A personal Magic: The Gathering results tracker: decks → versions → matches,
with a sideboard guide per version and analytics. Expo SDK 58, React Native,
TypeScript, Expo Router, expo-sqlite. It ships as a GitHub Pages web app
(installable PWA) and can be built natively with EAS. Data is local; optional
sync goes through the app's shared Cloudflare Worker + D1 database
(`worker/`): passkey accounts, one-time link codes to add a device, rows
per user.

User-facing docs: `README.md`. Technical docs: `docs/DEVELOPMENT.md`.

## Workflow

- All work goes straight to `main`. Do not open pull requests or create
  branches unless asked.
- Before saying a task is done, run `npm run check` (typecheck, lint, unit
  tests, UI tests) and make sure it passes.
- For anything visible, export the web app (`npm run web:build`) and check
  it in a headless browser (Playwright is preinstalled in the cloud
  environment) at a phone width and a desktop width. Serve `dist/` with a
  static server that falls back to `index.html`.
- Every push to `main` deploys to GitHub Pages via
  `.github/workflows/deploy-pages.yml`.
- `README.md` is the user guide. Whenever functionality changes (a feature
  is added, removed, moved or behaves differently), update the README in the
  same change so it still describes the app as shipped. Technical changes go
  in `docs/DEVELOPMENT.md`.
- `lib/changelog.ts` is the in-app Version history. Every user-visible
  change is its own release: one feature or one fix per version, with only
  the notes that belong to that change. Never add an unrelated note to an
  existing release, even an unpublished same-day one; start the next
  version instead. A feature or changed behaviour bumps the minor version,
  a fix bumps the patch. Bump `APP_VERSION` and `version` in `app.json` and
  `package.json` together (`npm version x.y.z --no-git-tag-version` does
  the last two) and keep `tests/changelog.test.ts` passing. Purely
  technical changes (docs, refactors, tests) get no release.

## Where things live

```
app/            Expo Router screens; (tabs)/ is Decks · Players · Opp. decks · Events, each a stack;
                (tabs)/(decks,players,opponents,events)/ holds every non-modal sub page (shared routes)
                so the tab bar / rail stays; modals (new, edit, log match) sit at the root
components/     ui.tsx (Screen, Card, Grid, Split, PageHeader, Pager, Button…),
                Stats.tsx, DeckCard, DeckHero, NavLinks (the one nav list both menus render), SideNav (wide rail),
                MobileHeader + MobileMenu (phone header and drawer),
                SyncBanner (floating sync pill), CardCacheWarmer (fills the card cache for every list at start-up and after a sync), ManaPicker, MatchupNotes (fold-out of earlier match notes vs a deck),
                CardListEditor (card rows with count + Scryfall names), forms/
hooks/          useFocusedQuery (re-runs a query on focus and on data changes),
                useCardData (Scryfall card data for a list of names via the local cards cache and lib/cardCache.ts), debounced for lists being typed,
                useBreakpoint (compact < 700 ≤ medium < 1024 ≤ wide),
                useCardNameSuggestions (local names, then Scryfall)
lib/            Pure logic and data access. repo.ts is the only place SQL
                reads/writes happen; db.ts holds schema + migrations.
                cardLines.ts reads/writes "+2 Card" lists and pasted decklists;
                a match's sideboarding is stored as one such text (in then out).
constants/      Colors.ts (theme tokens), app.ts (repo/issue URLs)
public/         Web template (index.html with %BASE_URL% placeholders,
                manifest, icons, yield.html hand-off page)
scripts/        build-sw.mjs: fills placeholders and writes the service worker
tests/          node --test suites for lib/ (npm test); sqlite.ts runs the real schema on node:sqlite
tests/ui/       jest + React Native Testing Library: the real app rendered from app/ through
                expo-router/testing-library on an in-memory database (npm run test:ui); harness.tsx has openApp/seed
worker/         Shared sync server: Cloudflare Worker (passkey accounts, per-user rows) + D1 migrations; its own package.json
                (npm run deploy / migrate there); excluded from the app's tsc and lint
assets/logo/    SVG sources for every icon
```

## Rules of the codebase

- **Schema changes** are forward-only migrations in `lib/db.ts`: bump
  `PRAGMA user_version` and append a block. Never edit an earlier block.
- **New columns must flow through** `lib/types.ts`, `lib/repo.ts` (insert,
  update, select), `lib/backup.ts` (export SELECT, `parse*` with a default so
  older files still load, import INSERT) and `tests/fixtures.ts`. Sync and
  merge work on the backup format, so this is what makes a field sync.
- **Merging** (`lib/merge.ts`) is pure and keyed by `uid` + `updated_at`
  with tombstones for deletes. Keep it pure and keep its tests passing.
- **Keep logic in `lib/`** as pure functions with tests; screens and
  components stay thin. Tests import `.ts` files directly through
  `tests/register.mjs`.
- **Every user-visible behaviour has a UI test** in `tests/ui/` (see
  `docs/DEVELOPMENT.md`, Tests): open the app at the screen with
  `openApp(url, seed)`, act like the user and assert the text, the route and
  the database rows. Adding, moving or changing a feature means adding or
  changing its test in the same commit; a feature without a test is not
  done. Repo queries and migrations are tested in `tests/repo.test.ts` and
  `tests/db.test.ts` on the real schema.
- **Responsive layout**: use `Screen` (width `narrow` for forms, `wide` for
  dashboards), `Grid`, `Split` and `PageHeader` from `components/ui.tsx`
  rather than ad-hoc media logic. Wide screens hide the tab header and show
  the side rail; tab screens render `PageHeader` for their title.
- **New screens** go in `app/(tabs)/(decks,players,opponents,events)/` and get a
  `Stack.Screen` entry in that folder's `_layout.tsx`, unless they are
  modal forms, which go under `app/deck/` and the root `_layout.tsx`. A
  tab page with a dynamic segment must be a leaf file
  (`version/[versionId].tsx`), never a directory index: Expo Router prefers
  a directory index in the current group over a root modal with a static
  name at that position, so `version/new` would open the version page.
  `tests/routes.test.ts` resolves every modal href with the router's own
  matcher; add new modals to it.
- **Deck accents**: `lib/accent.ts` → colour identity when set, otherwise a
  hash of the name. Banner text is always white, so use the `deep` stops
  behind text.
- **Floating lists and popovers** never rely on `zIndex`: every View is a
  stacking context on web and native orders siblings by zIndex, so a list
  positioned inside a form gets painted over by whatever follows. Render
  them through the Screen's overlay layer instead (`useAnchoredOverlay` in
  `components/Overlay.tsx`, as `AutocompleteInput` does), which places the
  node next to its anchor and re-measures on scroll and layout.
- **Web specifics**: `web.output` is `single`; `+html.tsx` is not used, the
  template is `public/index.html`. The SQLite database holds exclusive file
  handles, so only one tab/window may have it open; `DatabaseGate` and
  `lib/instanceLock.web.ts` handle hand-off. Service worker is cache-first
  for assets and network-first for navigations, keeps the previous build's
  cache (pages load route chunks and the SQLite worker lazily), and the
  start-up spinner is `LaunchWatchdog`, which offers a reload after 8 s.
- **Lint gotchas**: React Compiler rules are on. Do not call setState
  synchronously inside an effect (move it to the event handler); escape
  apostrophes in JSX text.
- **Alerts**: use `confirmAsync` / `notifyAsync` from `lib/confirm.ts`
  (`Alert.alert` is a no-op on web).
- **External services**: Scryfall (card names and art) and the shared sync
  Worker (`SYNC_SERVER_URL` in `constants/app.ts`). Both must fail soft so
  the app works offline. Keep the Worker on
  Cloudflare's free tier: one request per sync, no polling, and no query
  that scans a user's rows on an ordinary sync.
- **Display preferences** (lib/preferences.ts, `useBoolPreference`) live in
  the device settings store, not the database: not synced, not in backups.
- **Card data cache**: the `cards` table (lib/cardData.ts) is a local
  Scryfall cache keyed by the name as written in a list. It is not synced
  and not in backups, so it is exempt from the column rule above; anything
  derived from it must cope with a card being absent.
- **Sync rows**: anything that changes the backup format changes what the
  Worker stores as `payload`; the Worker never parses payloads, so no server
  change is needed for new fields, but `parseBackup` defaults must still
  cover them.

## Commands

```bash
npm run check        # tsc --noEmit + expo lint + node --test + jest (UI)
npm run test:ui      # jest alone; npx jest tests/ui/<file> for one suite
npm run web:build    # export web app into dist/ with service worker
npx expo start       # dev server (press w for web)
```
