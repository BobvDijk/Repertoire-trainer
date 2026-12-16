// Puzzles from your games: the position before one of your mistakes or blunders, where you find a
// better move. They come from the games' evaluations (Lichess analysis or analysed on this device) and
// are trained as cards ("puzzle:<game key>:<ply>"), so they follow the same review schedule as your
// repertoire moves. A puzzle you never did is due; the cards store only your results.
import { gameMistakes, winChance, cpOf } from './analysis.js';
import { gameKey } from './review.js';
import { cardId } from './cards.js';

/** A move good enough to count as solved: it loses less than this much win chance (not even an inaccuracy). */
export const GOOD_DROP = 0.1;

/** The puzzles in games (newest games first): [{id, g, m}] for your mistakes and blunders with a known better move. */
export function puzzlesFrom(games) {
  const out = [];
  for (const g of [...games].sort((a, b) => (b.t || 0) - (a.t || 0))) {
    if (!(g.ev && g.ev.length)) continue;
    for (const m of gameMistakes(g, 'mistake')) if (m.best) out.push({ id: cardId('puzzle', gameKey(g) + ':' + m.ply), g, m });
  }
  return out;
}

/**
 * How good your answer is. san: your move; after: the evaluation after it (White's view, as the
 * games store them) or undefined when not checked yet. Returns "best" (the engine's move), "played"
 * (what you played in the game), "good" (about as good as the best), "bad" (not good enough) or
 * "check" (needs an engine evaluation).
 */
export function verdict(p, san, after) {
  const { m, g } = p;
  if (san === m.best) return 'best';
  if (san === m.san) return 'played';
  if (after === undefined || after === null) return 'check';
  const s = g.c === 'b' ? -1 : 1, drop = winChance(s * cpOf(m.before)) - winChance(s * cpOf(after));
  return drop < GOOD_DROP ? 'good' : 'bad';
}
