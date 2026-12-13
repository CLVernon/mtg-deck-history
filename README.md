# MTG Deck History

A mobile app for tracking a competitive Magic: The Gathering journey. Built with
[Expo](https://expo.dev) (React Native + TypeScript), [Expo Router](https://docs.expo.dev/router/introduction/)
and a local [SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) database.
Everything is stored on the device; no account or server is required.

## What it does

- **Decks** – the top level. Each deck has a name, format and notes.
- **Version history** – each deck has numbered versions. A version holds a
  Moxfield (or any other deck builder) link, an optional pasted text deck list,
  a label such as "post-ban update", and notes. There is no deck builder on
  purpose; link to the tool you already use.
- **Sideboard guide per version** – one plan per opponent deck with cards in,
  cards out and notes. Creating a new version can copy the previous version's
  guide as a starting point.
- **Match results** – logged against a deck version with date (native date
  picker), opponent name, event, opponent deck, game wins / losses / draws,
  whether game 1 was on the play or the draw, what was sideboarded, and
  free-form notes. While logging, the sideboard plan for that version and opponent deck is
  shown with a one-tap "Use this plan" button.
- **Autocomplete** – event, opponent name and opponent deck fields suggest
  previous entries (most recently used first) so names stay consistent.
- **Deck analytics** – match and game win rates, recent form, current streak,
  play vs draw, and breakdowns by version, opponent deck, event and opponent.
  Filter to any single version.
- **Player analytics** – record against each opponent, by their deck, by your
  deck, by event, with full match history.
- **Opponent deck analytics** – record against each archetype, by your deck and
  deck version, by pilot, plus every sideboard plan you have written for it.

- **GitHub sync** – keep the data in a private GitHub repository. Connect with
  a fine-grained personal access token (Contents: read and write on that one
  repository), then push from the device you played on and pull on the other.
  Sync is whole-file and manual; the app tracks the file's blob sha and a
  content hash so it can warn before either side overwrites changes it has not
  seen. The token is kept in the device keychain.
- **Backup & transfer** (icon on the Decks tab) – export everything as one JSON
  file and share it (AirDrop, iCloud Drive, Google Drive, email…), then import
  it on another device. Import replaces that device's data after confirmation.

Win rates exclude draws. Match outcome is derived from game counts (more wins
than losses is a match win).

## Project layout

```
app/                       Expo Router screens (file = route)
  (tabs)/                  Decks · Players · Opponent decks
  deck/[deckId]/           Deck overview, edit, matches, analytics
    version/               New version, version detail, edit, sideboard guide
    match/                 Log / edit match
  player/[name].tsx        Player analytics
  opponent-deck/[name].tsx Opponent deck analytics
components/                UI primitives, forms, stats widgets
hooks/useFocusedQuery.ts   Re-runs a DB query whenever a screen gains focus
lib/db.ts                  SQLite schema and migrations
lib/repo.ts                All database reads and writes
lib/analytics.ts           Pure win-rate / grouping / form helpers (unit tested)
lib/backup.ts              JSON backup export, validation and import (unit tested)
lib/githubSync.ts          GitHub contents-API client and change hashing (unit tested)
lib/syncStore.ts           Sync settings and last-synced state (token in SecureStore)
lib/base64.ts              UTF-8 safe base64 for the GitHub API (unit tested)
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

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # node --test on lib/ (analytics, backup, base64, github sync, links)
npm run check       # all three
```

## Data model

```
decks 1──* deck_versions 1──* sideboard_guide_entries
  │               │
  └───────* matches ┘        (a match references its deck and the version played)
```

Schema changes go in `lib/db.ts` as a new numbered migration block.
