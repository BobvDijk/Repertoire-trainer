# Roadmap

Growing the trainer from an opening tool into a personal coach: middlegames and endgames that come
out of your repertoire, lessons from your own Lichess games, and a weekly study plan.

Decisions so far:
- **Lichess only** (no Chess.com for now).
- **No AI explanations**: suggestions come from clear rules, so the app can always say why.
- The app stays a free static site; Firebase only for (optional) sync.

Each milestone ships as one or more pull requests.

## M0 · Groundwork
- [x] Split `src/app.js` into UI modules (`src/ui/`), with the shared state in one place.
- [x] One card format and scheduler for everything you train: repertoire moves, puzzles from your
      games, plan cards, endgame drills (spaced repetition, like Smart review today).
- [x] Navigation in sections: **Repertoire · Games · Train · Plan**.
- [x] Split the synced data into smaller documents (each Firestore document is limited to 1 MB, and
      saved evaluations, analysed games and puzzles will grow). Evaluations have their own document;
      the rules allow `games-…`, `notes-…`, `plan-…`, `cards-…` for what's coming.

## M1 · Game analysis
- [x] Fetch your Lichess games with evaluations (`evals`) and clock times (`clocks`); Update from Lichess
      for games analysed there later.
- [x] Games without Lichess analysis: analyse them with Stockfish on the device (Analyse on this
      device, while Games is open), and keep the results.
- [x] Find inaccuracies, mistakes and blunders (by the drop in winning chances, like Lichess) and tag
      them: phase (opening / middlegame / endgame), short on time, a win let go, a missed mate.
      Shown in Games, on the board with your move and a better one.
- [x] Game view with an evaluation graph; jump to each mistake (◀ ▶ step through the game).

## M2 · Puzzles from your mistakes + stats
- [x] Every mistake becomes a "find the better move" card (missed wins too), scheduled like the rest.
- [x] Where you lose points: by phase, opening and time control (in Games, next to the mistakes).

## M3 · Middlegames from the repertoire
- [x] Where your lines end, grouped by opening and by pawn structure (IQP, Carlsbad, Maroczy, ...).
- [x] What's played next there (Lichess explorer) and master games from those positions.
- [x] Your own notes and plans per position (synced), and "what's the plan?" cards.
- [x] Play the position out against Stockfish at a strength you pick (1350–2800).
- [x] …and against **Maia** (human-like): challenge the Maia bots on Lichess (maia1 ~1100, maia5
      ~1500, maia9 ~1900) from the position on the board.
- [ ] Maia in the browser (offline, any rating): the weights are lc0 networks (GPL-3.0, like this
      app) that need converting to ONNX and hosting (~1–2 MB per rating).

## M4 · Endgames
- [x] Endgames reached in your games, by type, linked to the game.
- [x] A built-in set of essential endgames (Lucena, Philidor, opposition, ...).
- [x] Drills against the Lichess tablebase (up to 7 pieces): "win this" / "hold the draw".
- [x] Which endgames each of your openings tends to lead to (from your games).

## M5 · Coach
- [x] **Training time per weekday** (e.g. Mon 20 min, Tue 0, … Sun 60).
- [x] A **suggested breakdown** of that time over Repertoire · Game mistakes · Middlegame · Endgame ·
      Model games, from your data (what's due, where you lose points), each with a short reason.
- [x] **Change it yourself** (minutes or %); the rest adjusts, your changes stay, and
      "Reset to suggested" brings the suggestion back.
- [x] **Today's homework** from that plan, sized by how long things take you (measured as you train); streak and week progress.
- [x] Weekly report: what you did, what improved, weak spots, next week's suggestion.
- [x] Goals, e.g. "know my Black repertoire by March".

## Constraints
- Stockfish lite is slower on phones: analysis runs in the background and is saved.
- Lichess rate limits: cache and space out requests, like the opening book does.
- Push reminders would need a server (Firebase Cloud Messaging); the Today screen on opening doesn't.
