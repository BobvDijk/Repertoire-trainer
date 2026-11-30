// Progress overview: how well you know your own moves, per chapter, and your weakest moves.
// A move is "new" (never seen or practised), "due" (Smart review wants it now), "learning" (seen,
// or just got wrong, but not yet reviewed twice in a row) or "known" (reviewed at least twice).
import { posKeys, edgeKeys, isWhitePly, stripCheck, prepare } from './position.js';
import { dueness } from './smart.js';

/** Is ply i of line L a move of the repertoire's own side? */
export const isMine = (L, i) => isWhitePly(L, i) === (L.side !== 'b');

export function moveStatus(edges, key, now = Date.now()) {
  const e = edges[key];
  if (!e) return 'new';
  if (dueness(edges, key, now) >= 1) return 'due';
  return e[0] >= 2 ? 'known' : 'learning';
}

function count(keys, edges, now) {
  const c = { known: 0, learning: 0, due: 0, new: 0, all: keys.size };
  for (const k of keys) c[moveStatus(edges, k, now)]++;
  return c;
}

/** Your own moves (each position + move once): totals and per chapter that has lines. */
export function progressStats(lines, chapters, edges, now = Date.now()) {
  const all = new Set(), per = new Map();
  for (const l of lines) {
    prepare(l);
    const k = edgeKeys(l), set = per.get(l.g) || per.set(l.g, new Set()).get(l.g);
    for (let i = 1; i <= l.n; i++) if (isMine(l, i)) { all.add(k[i]); set.add(k[i]); }
  }
  return {
    total: count(all, edges, now),
    chapters: [...per].filter(([, s]) => s.size).map(([ci, s]) => ({ ci, name: chapters[ci].name, ...count(s, edges, now) })),
  };
}

/** Your moves you got wrong most often: [{key, l, i, misses}], most misses first. */
export function weakMoves(lines, edges, limit = 10) {
  const found = new Map();
  for (const l of lines) {
    prepare(l);
    const k = edgeKeys(l);
    for (let i = 1; i <= l.n; i++) {
      const e = edges[k[i]];
      if (isMine(l, i) && e && e[2] > 0 && !found.has(k[i])) found.set(k[i], { key: k[i], l, i, misses: e[2], last: e[1] });
    }
  }
  return [...found.values()].sort((a, b) => b.misses - a.misses || b.last - a.last).slice(0, limit);
}

/**
 * The repertoire's moves in a position: edge keys of the lines through posKey `key` whose next move
 * is one of `sans` (written with or without check marks). Used to turn a game mistake into practice.
 */
export function repertoireMoveKeys(lines, key, sans) {
  const want = new Set(sans.map(stripCheck)), out = new Set();
  for (const l of lines) {
    const j = posKeys(l).indexOf(key);
    if (j >= 0 && j < l.n && want.has(stripCheck(l.mv[j + 1].san))) out.add(edgeKeys(l)[j + 1]);
  }
  return [...out];
}
