// Repertoire builder: cover the positions you are likely to meet, by how often they come up in
// Lichess games at your level. A position's chance is the product of the opponent moves leading to
// it (your own moves don't count: you choose them). From a starting position the walk goes most
// likely first: at the opponent's turn every reply that keeps the chance >= threshold is covered
// (added if missing); at your turn it follows your repertoire, or lists the position as a to-do.
import { Chess } from '../vendor/chess.mjs';
import { posKey } from './position.js';

export const THRESHOLDS = [100, 200, 500, 1000]; // "1 in N games"

/**
 * start: {fen, path: SAN moves to reach it (from the chapter start), p: chance of reaching it}
 * side: 'w' | 'b' (whose repertoire); threshold: minimum chance (e.g. 1/200)
 * explorer(fen) -> Promise<[{san, share}]>   (one request per opponent position)
 * repMoves(posKey) -> Set of SAN moves the repertoire already has in that position (any side)
 * maxRequests: stop after this many explorer requests (the rest can be built in a next run)
 * Returns {add: [path], todo: [{path, fen, p}], requests, truncated}
 */
export async function buildCoverage({ start, side, threshold, explorer, repMoves, maxRequests = 120, onProgress, stopped }) {
  const add = [], todo = [], seen = new Set();
  const queue = [{ fen: start.fen, path: start.path, p: start.p }];
  let requests = 0, truncated = false;
  const has = (key, san) => { const s = repMoves(key); return !!s && [...s].some(x => x.replace(/[+#]/g, '') === san.replace(/[+#]/g, '')); };
  while (queue.length) {
    if (stopped && stopped()) { truncated = true; break; }
    queue.sort((a, b) => b.p - a.p);                       // most likely first
    const node = queue.shift(), key = posKey(node.fen);
    if (seen.has(key)) continue;                           // transposition: covered already
    seen.add(key);
    const ch = new Chess(node.fen);
    if (ch.isGameOver()) continue;
    const child = san => { const c = new Chess(node.fen); c.move(san); return c.fen(); };
    if (ch.turn() === side) {                              // your move: follow the repertoire
      const mine = [...(repMoves(key) || [])];
      if (!mine.length) { todo.push({ path: node.path, fen: node.fen, p: node.p }); continue; }
      for (const san of mine) {
        let f; try { f = child(san); } catch (e) { continue; }
        queue.push({ fen: f, path: [...node.path, san], p: node.p });
      }
      continue;
    }
    if (requests >= maxRequests) { truncated = true; break; } // the opponent's move needs the explorer
    requests++;
    if (onProgress) onProgress({ requests, todo: todo.length, added: add.length });
    const replies = await explorer(node.fen);
    for (const m of replies) {
      const p = node.p * m.share;
      if (p < threshold) continue;
      let f; try { f = child(m.san); } catch (e) { continue; }
      const path = [...node.path, m.san];
      if (!has(key, m.san)) add.push(path);
      queue.push({ fen: f, path, p });
    }
  }
  todo.sort((a, b) => b.p - a.p);
  return { add, todo, requests, truncated };
}

/** "1.e4 c5 2.Nf3" for SAN moves from a position with move number `num`, `black` to move first. */
export function sanPath(path, num = 1, black = false) {
  let out = '', n = num, w = !black;
  path.forEach((s, i) => { out += (w ? n + '.' : (i === 0 ? n + '…' : '')) + s + ' '; if (!w) n++; w = !w; });
  return out.trim() || 'Start position';
}
