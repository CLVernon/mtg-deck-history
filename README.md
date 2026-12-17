# MTG Deck History

Track your competitive Magic: The Gathering journey: the decks you play, every
version of each list, a sideboard guide per version, and all your match results,
with win rates by deck, version, opponent and matchup.

Your data lives on your own device. If you want it on more than one device, a
free account (sign in with a passkey, no password) keeps every device the
same.

**Open the app:** <https://clvernon.github.io/mtg-deck-history/>

---

## Contents

- [Getting started](#getting-started)
- [Install it on your phone](#install-it-on-your-phone)
- [Decks](#decks)
- [Versions](#versions)
- [Sideboard guide](#sideboard-guide)
- [Logging a match](#logging-a-match)
- [Looking at your results](#looking-at-your-results)
- [Using it on several devices](#using-it-on-several-devices)
- [Backups](#backups)
- [Offline use](#offline-use)
- [Tips and troubleshooting](#tips-and-troubleshooting)
- [Feedback](#feedback)

---

## Getting started

1. Open the app link above in your browser, or install it on your phone (next
   section).
2. Tap **New deck**. Give it a name, format and archetype, pick its colour
   identity, and optionally a key card. Fill in the first version: a label
   such as "RCQ list" and a link to the list on Moxfield (or wherever you
   build decks). The app has no deck builder on purpose; it links to the one
   you already use.
3. Tap **Log match** on the deck's card (or on its page) after each round
   you play.

That is the whole loop. Everything else is built on those matches.

## Install it on your phone

The app is a web app you can keep on your home screen like any other app.

- **Android:** open the app link in Chrome, open the menu (⋮) and choose
  **Add to Home screen** or **Install app**.
- **iPhone:** open the app link in Safari, tap the share button and choose
  **Add to Home Screen**.

It opens full screen with its own icon and keeps working without signal. On a
phone the four tabs along the bottom switch between Decks, Players,
Opp. decks and Events, and the menu button (≡) at the top right opens everything else:
new deck, backup, account & sync, this guide and the feedback link. On a desktop
or large tablet it lays itself out for the bigger screen: a navigation rail
on the left with the same links, deck cards in a grid, and stats beside the
lists. The tabs or the rail stay with you inside a deck, a player or any
other page, together with a back button; only the forms (new deck, log
match and the like) open on their own.

## Decks

The **Decks** tab lists your decks, most recently played first. Each card
shows the deck's colour band, its key card art (or its initials), format and
archetype, the version you are playing now, and your record with that
version. The all-time record across older versions sits underneath when
there is one.

When creating or editing a deck:

- **Format** and **Archetype** suggest common choices plus anything you have
  typed before.
- **Colour identity**: tap the W, U, B, R and G pips (or C for colourless).
  The app names the combination for you, so W + R shows "Boros".
- **Key card**: start typing a card name and pick it from the list (names
  come from Scryfall). The card's art becomes the deck's picture, and if you
  have not chosen colours yet, the card's colour identity fills them in.
  A deck that has a key card but no picture yet (for example one that
  arrived from an older backup) fetches its art the next time the Decks
  list or the deck's page opens with a connection.

A deck's page opens with a banner in the deck's colours showing the current
version's record, then tiles for the current version and for all versions,
your recent form, the version list, the last five events you played the
deck at (with the version you played and the deck's record at each,
linking to the event) and a paged match history.

## Versions

A deck's list changes over time, and the app keeps every version so results
stay tied to the exact list that earned them.

- The first version is **v1** and is created with the deck.
- Tap **New version** on the deck page. Choose **Minor** for a few card swaps
  (v1 becomes v1.1, then v1.2) or **Major** for a new build (v2). Give it a
  label and build the list.
- The deck list is edited as card rows, main deck and sideboard apart: set
  the count with − and + and type the name, with Scryfall suggesting cards
  as you type. Each list shows its total, in amber when the main deck is
  short of the format's minimum (60, 40 for Limited, 100 for Commander) or
  the sideboard is over 15. **Paste a list instead** takes a text export
  from Moxfield, Arena, MTGO or plain "4 Card Name" lines and turns it
  into rows. Beside the rows (under them on a phone) the list is shown
  visually, in the same columns as the version page, as you type; tap a
  card there to add or remove a copy, or to move a copy between the main
  deck and the sideboard. A link to the list on a deck site is optional.
- A version's page shows the list in a **Visual** view laid out like
  MTGO: columns by mana value with the lands in their own column, each
  card as its picture stacked under the one above with its name and count
  on a strip. Two checkboxes above the columns, remembered on the device,
  choose between one tile per card with its count and one tile per copy,
  and whether the name strip is shown (off unless you turn it on; a
  single tile then carries its count in the top right). Tap a
  card to see it large. The card count, the average
  mana value, whether every card is legal in the deck's format (banned or
  not-legal cards are named) and the companion check sit with the
  version's details at the top of the page, in either view. Card details come from
  Scryfall the first time a list is opened with a connection and are kept
  on the device. Bans are announced on Mondays at 4pm UK time, so a list
  opened after that is checked against Scryfall again. In the background
  the app also fetches the cards of every list it holds, at start-up and
  after a sync, so a list you have never opened on this device still
  shows pictures, legality and the companion check offline. **Text**
  shows the plain list.
- A companion in the sideboard (Lurrus, Yorion, Jegantha and the rest) is
  checked against the main deck: the list and the editor say whether it
  can be your companion and name the cards that break its rule, or how
  many cards a Yorion deck still needs.
- A new version starts with the previous version's deck list already in
  the rows, ready to tweak, and can copy its sideboard guide as a
  starting point.
- A version with a deck list offers **Copy list** (the plain text every
  deck site, Arena and MTGO import), **Download .txt** (the share sheet on
  a phone) and **Registration sheet**, which opens decklist.org with the
  main deck and sideboard already filled in, ready to add your name and
  print for a tournament.

Match logging always picks the newest version by default; you can choose an
older one if you are playing it.

## Sideboard guide

Each version has its own guide: one plan per opponent deck with cards in,
cards out and notes. Open a version and tap **Add matchup**. Cards are added
one row at a time: set the count with the − and + buttons and type the name.
If the version has a decklist, its own cards are suggested first (sideboard
cards for **Bring in**, main-deck cards for **Take out**), then any Magic
card by name from Scryfall. Each list shows how many cards it holds, and a
line under them sums the plan up ("3 in, 3 out"); it turns amber when the
counts differ, since the deck would change size. If you have already
logged matches against that deck with their sideboarding filled in, those
plans appear under **Previously sideboarded vs that deck** as you type its
name, with how often each was used, its record and the versions it was
played with; **Use** copies one into the lists (or replaces them), so a
guide can be written from what you actually did at the table. The notes
from those matches fold out under **Previous notes vs that deck**, above
the plan notes. Plans
against similar decks are often alike, so a plan can be duplicated: the copy button on a
plan in the version's guide, or **Duplicate for another matchup** when
editing one, opens a new plan with the same cards and notes and the
opponent deck left for you to name. Under the guide, **Played without a
plan** lists the decks this version has faced that have no plan yet, with
your record against each; tap one to start its plan with the deck filled
in. The guide shows up by itself when you log a match against that deck,
and the opponent-deck pages list every plan you have written against that
archetype.

## Logging a match

Tap **Log match** on a deck page. The form is meant to stay open while you
play:

- **Date** defaults to today. **Event** (FNM, RCQ…), **Opponent** and
  **Opponent deck** suggest what you have typed before, so names stay
  consistent and your stats stay together.
- **Which event the match joins**: under the event name, a **New event**
  chip comes first, then chips for the events of the last week (and any
  casual one) with their days. A line says what will happen: a name that
  matches an event played on the match's date continues it ("Continues
  FNM, 3 matches so far"), anything else starts a new event. Tap an
  event's chip to add the match to it instead, for day two of a
  tournament, or tap **New event** to start a second league with the same
  name on the same day. Casual play (a name
  containing "Casual") continues the existing casual event whatever the
  date.
- Typing an opponent's name shows the decks they have played against you
  before, with your record against each, as one-tap chips.
- With an opponent named, **Look up … on MTGGoldfish** opens their player
  page there, which lists the MTGO decks they have put up results with
  (there is no public API for this, so it opens in the browser).
- Once the opponent deck is in, the form shows your **sideboard guide** for
  this version and matchup, and how you **sideboarded against that deck
  before** (grouped into distinct plans with their record and whether they
  match the guide). Each has a **Use** button that fills in the **Brought
  in** and **Took out** lists, which work exactly like the guide's: counts,
  card names with the deck's own cards and Scryfall suggestions, and the
  "3 in, 3 out" line under them.
- If there is no plan for that deck, you can **borrow a similar matchup's**:
  search your other plans (every version of the deck) and pick one; it is
  shown like a guide with the same **Use this plan** button.
- **Previous notes vs that deck** fold out under the opponent deck: the
  game and match notes from every earlier match against it, newest first,
  each with its result, version and event.
- Count **game wins, losses and draws** with the steppers; the match result
  is worked out from them. Note whether game 1 was **on the play or the
  draw**.
- Write notes per game and overall match notes.

Tap any match later to edit or delete it.

## Looking at your results

- **Deck page**: current-version and all-time tiles (matches, match win
  rate, games, game win rate), recent form, and the full match history.
  **Search & filter** finds matches by any text and filters by version,
  result, play/draw, event and opponent deck, showing the record of whatever
  is selected.
- **Analytics** (button on the deck page): win rates, streak, play vs draw,
  and breakdowns by version, opponent deck, event and opponent. Tap a version
  to limit everything to it.
- **Players** tab: your record against each opponent, by their deck, by your
  deck and by event, with history.
- **Opp. decks** tab: your record against each archetype, filterable to a
  single one of your decks, with breakdowns by your deck and version, by
  pilot, and every sideboard plan you have written for it.
- **Events** tab: every tournament, league night or FNM you logged matches
  under, most recent first, with the days it ran, the decks you played and
  your record. Open one for its matches and breakdowns by your deck,
  opponent and their deck, or rename it (every match moves with it). Each
  event is its own thing, not just a name: the match form decides which
  event a match joins (see [Logging a match](#logging-a-match)), so "FNM"
  on two Fridays is two events, two leagues on one day stay apart, and a
  two-day tournament is one event. Two events with the same name on the
  same day are numbered "(1)" and "(2)".

Win rates leave draws out. A match is a win when you won more games than you
lost.

## Using it on several devices

Sync keeps the same data on your phone, tablet and computer. Each device
pushes its changes a few seconds after you make them and picks up the
others' changes whenever you open the app.

### Your account

Free, and nothing to install. Open **Account & sync** from the menu on a
phone or the rail on a wide screen, enter a name and create a passkey: your
phone or computer confirms it is you with Face ID, Touch ID, Windows Hello
or a PIN, and there is no password. Only your name and your decks and
matches are stored. Start on your phone if you can: a passkey saved there
also signs in a computer by scanning a QR code.

### Adding another device

The quickest way is a link code. On the device that is signed in, open
**Account & sync → Link another device → Show a link code**. On the new
device, open **Account & sync**, enter the code under **Have a link code?**
and it is signed in. A code works once and expires after 10 minutes.

Alternatively choose **Sign in with a passkey** on the new device. If your
passkeys sync through iCloud Keychain, Google Password Manager or a password
manager, the passkey is already there; a passkey held on a phone can also
sign in a computer through a QR code. A Windows Hello passkey stays on that
PC, which is what the link code is for.

Once signed in, **Add a passkey** saves one on that device so it can sign in
by itself next time; on a computer the prompt can also save it to your
phone. The account screen lists every passkey and can remove one, sign the
device out (its data stays), or delete the account and everything stored
for it. An account can hold 25,000 rows (a deck, a version, a
sideboard plan or a match is one row each), which is more than a lifetime of
matches; if it ever fills up, delete what you no longer need on one device
and use **Replace the account with this device**.

Passkeys work in the web app (Safari, Chrome, Edge or Firefox). The native
builds cannot create or use one yet.

The account lives on the app's shared sync server, a Cloudflare Worker and
D1 database run by the project; see `docs/DEVELOPMENT.md` for how to host
your own.

### How conflicts are handled

When two devices have both changed things, their data is merged item by item
rather than one side wiping out the other: new items from both sides are
kept, an item edited on both keeps the most recent edit, and deletions carry
across. A small pill along the bottom of the screen tells you when a sync is
running, waiting for a connection, or has failed and will be retried; tap it
to open the sync screen. If a deck looks incomplete on one device (no
colours, no key card) but right on another, open **Account & sync** there
and tap **Sync everything again**: the device fetches the whole account
and the merge keeps the fuller copy of anything that differs. The same
screen can also replace either side with the other outright.

### A guard against wiping the account

Deleting a deck on one device deletes it everywhere, which is normally what
you want. But a device that still holds old copies of your decks, or one
where you deleted decks you meant to keep, would wipe every other device on
its next sync. So the server refuses a sync when a device's deletions of the
last 15 minutes would remove most of what is in your account (five items or
more, and at least half of them), and the pill along the bottom says sync
is paused. Open **Account & sync** and choose: **Keep the account's data**
puts back everything that device deleted in the last 15 minutes, in the
account and on every device, or **Delete them from the account too** goes
ahead (and deleting more in the next 15 minutes is not questioned again).
Deleting one deck and its matches stays under the bar unless it is most of
what you have.

Deletions made on a device before it joins an account stay on that device:
clearing out sample data or a stale copy and then entering a link code does
not delete anything from the account.

## Backups

**Backup & transfer** exports everything as a single file you can share or
save (AirDrop, Google Drive, email…) and import on another device. Importing
replaces that device's data after you confirm. With an account, a backup
file is a belt-and-braces copy; the account already holds everything.

## Offline use

Everything works with no connection: logging, editing, browsing stats. If
sync is set up, changes queue on the device, the Decks tab says
"Offline · changes will sync when you are back online", and they sync by
themselves as soon as you are connected again. Only the key-card lookup
needs a connection.

## Tips and troubleshooting

- **Keep names consistent.** Stats group by exact opponent and deck names
  (ignoring case). Use the suggestions rather than retyping.
- **Stuck on the spinner when opening.** After about eight seconds the
  app says so and offers a **Reload** button; reloading fixes it. This
  mostly happened right after an update, and the update is now handled
  so that it should not recur.
- **One window at a time.** The web app can be open in only one tab or
  window per browser. If you open a second one, the older one steps aside,
  offers a button to take over, and comes back by itself once the newer
  one is closed. On Android, the installed app and a Chrome tab share the
  same storage, so the same rule applies.
- **On iPhone, the home-screen app has its own data**, separate from the
  Safari tab you installed it from. Sign in (or enter the link code) inside
  the installed app, not only in Safari, and it fills up from your account.
- **Deck pictures are missing.** Card art loads from Scryfall each time, so
  it needs a connection and a browser that is not blocking
  `cards.scryfall.io`. A deck that has a key card but no picture is looked
  up again automatically when the Decks list opens.
- **The icon or look is out of date on your phone.** The installed app
  updates itself the next time it is opened with a connection. For a new
  home-screen icon, remove the shortcut and add it again.
- **Lost the device?** If you had an account, install the app on a new
  device and sign in with a passkey from another device, or with a link code
  shown on one; everything comes back. A backup file restores the rest.
- **"Sync paused" after adding a device.** That device was about to delete
  most of your account, see [the guard](#a-guard-against-wiping-the-account).
  On it, open **Account & sync** and tap **Keep the account's data**.

## Feedback

Found a bug or want something added? Use **Report an issue or suggestion**
inside the app (in the menu on a phone, in the side rail on a wide screen),
or open an issue here:
<https://github.com/CLVernon/mtg-deck-history/issues>.

**Version history**, next to it in the Help section, lists every release
and what changed, ten a page, and shows which version you are on. The
search box narrows the list to releases that mention every word you type,
in the version number, title, date or notes.

## For developers

How it is built, how to run it locally, the sync and merge rules and the
Pages deployment are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

---

Card names and art come from [Scryfall](https://scryfall.com). Magic: The
Gathering is © Wizards of the Coast. This is an unofficial fan project and
is not affiliated with or endorsed by Wizards of the Coast.
