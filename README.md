# Repertoire Trainer

Play through, explore and drill a chess opening repertoire from PGN files, in the browser.
Data is stored on the device (localStorage). The app only goes online for the optional Lichess game review
(public game data) and, if you sign in, to sync your repertoires, settings and progress through your account
(Firebase; each user can only read their own data).

## Features
- Four sections next to the board: **Repertoire** (play through and explore), **Games** (review your
  Lichess games), **Train** (practice, puzzles, plans, drills) and **Plan** (the coach).
- Import White and Black repertoires (PGN with variations, comments, `[%cal]`/`[%csl]` arrows).
- Auto-play lines, step through them, or explore from any position by making moves on the board.
- Modes: full lines, from the branch point, and **Smart review** (spaced repetition per move).
- **Practice**: the app plays the opponent and you play your moves. 🔍 Look around pauses it, with
  everything from view mode (tree, book, explore, engine, Lichess), and takes you back to the same spot.
- **✚ Add line** (Repertoire, Train, and a game or puzzle position in Games): play several moves on the
  board, both sides, then add them to your repertoire in one go (take back, cancel, undo). A move off
  your repertoire also offers "Add a line from here". **↗ Lichess** opens the position on the board in
  the Lichess analysis board, in every section.
- **🗑 Remove move** (Repertoire, Train, and a game or puzzle position in Games and Train, when your
  repertoire has the move): removes the last move on the board and everything after it, whatever move
  order gets there. **🗑 Remove line** (Repertoire, Train) removes only the line you're on, from where it
  branches off; other lines stay, also ones that transpose into it. Both ask for a second tap and have
  Undo; "Restore removed moves" on the Repertoires screen brings everything back.
- Repertoire tree view with transpositions.
- Picks up where you left off: the chapter you were on, and in view modes the line and move (synced too,
  so another device opens there until you start doing something on it).
  Chapters are marked ⚪ White / ⚫ Black.
- **Lichess game review**: finds where your games left your repertoire, plus a quiz on those positions.
- **Mistakes in your games** (Games): blunders, mistakes and inaccuracies from Lichess's analysis, by
  phase, with time trouble and missed wins; tap one to see it on the board with a better move.
  Games Lichess hasn't analysed can be analysed with Stockfish on the device. **Where you lose points**
  shows what your mistakes cost per game by phase, short on time, speed and opening. **Endgames in
  your games**: the endgames you reached by type (rook, pawn, opposite-coloured bishops, ...), your
  score and what mistakes cost in them, and which endgames each opening leads to.
- **Middlegames** tab: where your lines end, grouped by pawn structure (IQP, Carlsbad, Maroczy bind,
  French chain, ...) or by chapter; tap one to go there. Write **your plan** for a position there (it
  shows with the moves, syncs, and Train asks you for it: "what's the plan?"). **Play it out** against
  Stockfish at a strength you pick (1350–2800), with take-backs, or **challenge a Maia bot** on
  Lichess (human-like, ~1100 / 1500 / 1900) from that position. The Book tab (Masters) lists master games
  through a position.
- **Endgame drills** (Train): win a won position or hold a drawn one against the Lichess tablebase's
  perfect defence: essential endgames (mates, king and pawn, Lucena, Philidor) and small endgames
  from your own games.
- **Plan** (coach): your training time per weekday; a suggested split over repertoire, game mistakes,
  middlegames and endgames from what's due and where you lose points (change any share, the rest
  adjusts; reset to the suggestion); today's homework from it, with what you've done, your streak
  and the week so far; goals ("know my Black repertoire by March") with the pace to get there; and
  a weekly report: what you did, what improved, weak spots and next week's split.
- **Puzzles from your games** (Train): the position before each of your mistakes and blunders; find a
  better move. The engine's move counts, and so does another move Stockfish finds about as good.
  Puzzles are reviewed on the same schedule as your repertoire moves. (Your games stay on the device
  they were fetched on; your puzzle results sync.)
- Installable and works offline (service worker).
- **Opening book** (Book tab): what Lichess players at your rating and above (or masters) play in a
  position, with results; add moves to your repertoire from it, or all common opponent replies at once.
  **Build from here** walks the tree by how often positions come up at your level (not a fixed depth):
  it adds every opponent reply you'll meet in at least 1 in N games (100–1000) and lists the positions
  where your own move is still missing, most likely first.
- **Stockfish evaluation** (optional): at the end of each line, or for any position with ⚖ Evaluate.
  Stockfish 19 lite (WebAssembly, ~1.9 MB) runs on the device and is only downloaded on first use.
- **Sync between devices** (optional, Firebase): sign in with email + password on each device to keep
  repertoires, settings, removed moves and lines, Lichess accounts and progress in step.

See [ROADMAP.md](ROADMAP.md) for what's planned next.

## Layout
```
index.html            page markup + piece SVGs
styles.css            all styles (phone layout at the bottom)
src/app.js            starts the app: loads the UI modules below, then your repertoires
src/ui/               UI modules (page wiring), one per feature:
  state.js              state shared between them (current line, move, pool, ...)
  dom.js                page helpers, storage, settings, the note under the controls
  player.js             picking lines, board and move list, playback and controls
  board.js              moving pieces (tap or drag), settings controls
  repertoire.js         loading, PGN export, removing/adding moves, where you left off
  eval.js               Stockfish evaluation of the position on the board
  games.js              Lichess game review and the mistake quiz
  tree.js, book.js      repertoire tree / tabs; opening book and Build from here
  stats.js, practice.js progress overview; practice mode
  sync.js, offline.js   sync between devices; offline and install
  sections.js           the section bar: Repertoire · Games · Train · Plan
  mistakes.js           Games: mistakes in your games
  puzzles.js            Train: puzzles from your games
  middlegames.js        Middlegames tab: where your lines end
  notes.js              your notes and plans per position, and reviewing them in Train
  playout.js            playing a position out against Stockfish
  drills.js             Train: endgame drills against the tablebase
  coach.js              Plan: time per weekday, the split, today's homework, streak, goals, report
  timing.js             how long items take you (for sizing homework)
  record.js             the position on the board anywhere: Lichess link, ✚ Add line
  remove.js             🗑 Remove move and Remove line, in every section
src/pgn.js            PGN parsing -> chapters and lines
src/position.js       position keys, line preparation, repertoire index, game analysis, tree graph
src/cards.js          cards: everything you train, one spaced-repetition schedule
src/smart.js          Smart review: that schedule applied to repertoire lines
src/review.js         Lichess API URL, NDJSON parsing, deviation summary
src/quiz.js           mistake quiz state and texts
src/effects.js        move sounds and speech
src/sync.js           sync engine (what to upload / take over / merge), no Firebase code
src/sync-firebase.js  Firebase Auth + Firestore glue, loaded only when sync is used
src/firebase-config.js  your Firebase project settings (null = no sync)
vendor/firebase/      Firebase JS SDK 10.14.1 (Apache-2.0), served from this site
vendor/stockfish/     Stockfish 19 lite, single-threaded WebAssembly build (GPL-3.0)
src/engine.js         Stockfish in a Web Worker over UCI; score / line formatting
src/book.js           Lichess opening explorer: URLs, parsing, rating bands, common replies
src/build.js          Build from here: cover replies by how often they come up
src/analysis.js       game analysis: winning chances, mistakes by kind and phase
src/puzzles.js        puzzles from your mistakes and how good an answer is
src/structure.js      pawn structures and where your lines end
src/notes.js          notes per position: merging between devices, plan cards
src/endgames.js       endgame types by material, the endgames in your games, essential endgames
src/tablebase.js      Lichess tablebase answers: results, judging a move, the best defence
src/coach.js          the suggested split, your changes to it, homework, what you did today
firestore.rules       security rules: each user can only read/write their own data
vendor/chess.mjs      chess.js 1.4.0 (BSD-2), its ES-module build
sw.js, manifest.webmanifest, icons/   offline / install support
test/                 node:test unit tests
e2e/                  Playwright browser tests
```

No build step and no dependencies: ES modules are loaded directly by the browser.

## Develop
```bash
npm test          # unit tests: node --test (Node 20+), no install needed
npm run serve     # http://localhost:8000 (modules and the service worker need http, not file://)
```

Browser tests (Playwright, Chromium) live in `e2e/`: phone layout, dragging and tapping moves,
⚓ explore, PGN quirks, removing moves, lines and repertoires, PGN export, Lichess review and quiz (with a
fake Lichess API), offline mode, and sync between two devices against the Firebase emulators.
```bash
npm ci && npx playwright install chromium   # once
npm run test:e2e                            # everything except sync (those skip themselves)
npm run test:sync                           # starts the Firebase emulators (needs Java 21), runs the sync tests
```
CI runs all of them on every push and pull request; the site is only deployed when they pass.

When you add or rename a file the app loads, add it to `SHELL` in `sw.js` and bump `VERSION`.

## Hosting
`.github/workflows/pages.yml` runs the tests on every push and deploys the default branch to GitHub Pages.
One-time setup: repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Sync between devices (Firebase)

Sync is off until `src/firebase-config.js` has your Firebase project's settings. One-time setup
(free "Spark" plan, no credit card):

1. Go to <https://console.firebase.google.com>, **Create a project** (Google Analytics not needed).
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable**.
   Then **Settings → Authorized domains → Add domain**: `bobvdijk.github.io`.
3. **Build → Firestore Database → Create database**, pick a location near you, start in
   **production mode**. Open the **Rules** tab, replace everything with the contents of
   [`firestore.rules`](firestore.rules) and **Publish**.
4. **Project settings (gear) → General → Your apps → Web (`</>`)**, register an app (no Hosting).
   Copy the `firebaseConfig` values into `src/firebase-config.js` (or send them to Claude).
   These values are not secret; the rules decide who can read what.
5. Optional hardening: in Google Cloud console → APIs & Services → Credentials, restrict the
   "Browser key" to the website `https://bobvdijk.github.io/*`.

What syncs: White/Black PGN, settings, import options, removed moves and lines, linked Lichess accounts
(newest change wins), progress: seen lines, Smart review and where you left off (merged, so
training on two devices adds up), and saved engine evaluations (merged; the deeper one wins). Downloaded Lichess games are not synced; each device fetches its own.
On a device that already has data, signing in takes the account's repertoires and settings.

Data model: `users/{uid}/data/{pgn-w|pgn-b|state|progress|evals|notes}` = `{t, by, json}`, each under
Firestore's 1 MB per document. The rules also allow names for data that's coming (analysed games,
more notes, plans: `games-…`, `notes-…`, `plan-…`, `cards-…`).

**Set up sync before December 2026?** Publish [`firestore.rules`](firestore.rules) again (step 3)
once: it now allows the `evals` and `notes` documents and the ones that are coming. Until then
everything else keeps working; evaluations stay inside `progress`, your notes stay on the device
they were written on, and the sync status says the rules need updating.

### Developing with the Firebase emulators
```bash
npx firebase-tools emulators:start --project demo-repertoire
```
Then open `http://localhost:8000/?emulator`: the app uses the local emulators instead of a real
project (only on localhost).

## Licence
GPL-3.0 (see [LICENSE](LICENSE)). Included third-party parts keep their own licences:
- Stockfish 19 (stockfish.js), GPL-3.0: `vendor/stockfish/` (source: https://github.com/nmrugg/stockfish.js,
  https://github.com/official-stockfish/Stockfish)
- chess.js 1.4.0, BSD-2-Clause: `vendor/chess.mjs`, `vendor/chess.js-LICENSE`
- Firebase JS SDK 10.14.1, Apache-2.0: `vendor/firebase/`
- Chess pieces "cburnett" by Colin M.L. Burnett, GPLv2+ (in `index.html`)
