// Smart review: spaced repetition for the moves of your repertoire lines. The schedule itself is
// the one for all cards (cards.js); here it's applied to lines: which line next, and where to start.
import { edgeKeys } from './position.js';
import { dueness, isDue, recordRight, recordWrong, recordLapse } from './cards.js';

export { INTERVALS, dueness } from './cards.js';

/** Line priority: sum of dueness over its due moves. */
export function linePriority(L, cards, now = Date.now()) {
  const k = edgeKeys(L);
  let s = 0;
  for (let i = 1; i <= L.n; i++) { const v = dueness(cards, k[i], now); if (v >= 1) s += v; }
  return s;
}

/** Ply to start a line from in Smart mode: just before its first due move (0 if none due). */
export function smartStartIndex(L, cards, now = Date.now()) {
  const k = edgeKeys(L);
  for (let i = 1; i <= L.n; i++) if (dueness(cards, k[i], now) >= 1) return i - 1;
  return 0;
}

/** A move reviewed now (seen in a line, or played right in practice). */
export const recordReview = recordRight;
/** A move played wrong in practice: its schedule starts over (due again after 4 hours). */
export const recordMistake = recordWrong;
/** A move you got wrong in a real game: due in practice right away, and counted as a mistake. */
export const recordGameMistake = recordLapse;

/** Pool order for Smart mode: highest priority first (tiny random jitter breaks ties). */
export function smartOrder(pool, cards, now = Date.now(), rand = Math.random) {
  const p = pool.map(l => linePriority(l, cards, now) + rand() * 0.01);
  return pool.map((_, i) => i).sort((a, b) => p[b] - p[a]);
}

/** Unique move keys of a pool of lines (transposed moves count once). */
export const poolEdgeKeys = pool => [...new Set(pool.flatMap(l => edgeKeys(l).slice(1)))];

/** How many of the given move keys are due (moves you never did count as due). */
export function dueSummary(keys, cards, now = Date.now()) {
  return { due: keys.filter(k => isDue(cards, k, now)).length, total: keys.length };
}
