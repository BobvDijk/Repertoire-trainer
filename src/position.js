// Position graph: stable position keys, line preparation (SAN -> moves/FENs),
// and the per-colour repertoire index used by game review and the quiz.
import { Chess, validateFen } from '../vendor/chess.mjs';

/** djb2 string hash, base-36. Used for line ids and position keys. */
export const hid = s => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/** Position key: placement + side to move + castling (ignores e.p./clocks), so transpositions match. */
export const posKey = fen => {
  const s = fen.split(' ').slice(0, 3).join(' ');
  return hid(s) + hid(s.split('').reverse().join(''));
};

/** Strip check/mate markers so "Nf3+" and "Nf3" compare equal. */
export const stripCheck = s => s.replace(/[+#]/g, '');

/** Play a line's SAN moves once and cache positions (L.pos), moves (L.mv), L.n, L.black, L.num, L.bad. */
// Lines share most of their moves; each move sequence is played only once and shared.
const PLAYED = new Map();

/**
 * Play one SAN move. Besides what chess.js accepts, this also takes over-specified moves like
 * "Ngf3" when only one knight can go to f3 (some programs write those): any notation that
 * matches exactly one legal move is played.
 */
export function playSan(ch, san) {
  try { return ch.move(san); } catch (e) { /* not legal as written: try the looser match below */ }
  const x = san.replace(/[+#]+$/, '').match(/^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQ]))?$/);
  if (!x) return null;
  const [, pc = 'P', ff, fr, to, pr] = x;
  const c = ch.moves({ verbose: true }).filter(v => v.piece.toUpperCase() === pc && v.to === to &&
    (!ff || v.from[0] === ff) && (!fr || v.from[1] === fr) && (!pr || (v.promotion || '').toUpperCase() === pr));
  return c.length === 1 ? ch.move(c[0]) : null;
}

/**
 * Play a line's SAN moves and cache positions (L.pos), moves (L.mv), L.n, L.black, L.num.
 * If a move can't be played the line stops there: L.bad = true, L.badAt = {ply, san}.
 */
export function prepare(L) {
  if (L.pos) return L;
  let ch = new Chess();
  // An invalid [FEN] header would leave chess.js with an empty board: use the start position instead.
  if (L.fen && validateFen(L.fen).ok) ch = new Chess(L.fen);
  const f0 = ch.fen();
  L.pos = [f0]; L.mv = [null]; L.black = ch.turn() === 'b';
  L.num = parseInt(f0.split(' ')[5]) || 1; L.bad = false; L.badAt = null;
  let key = f0, live = true; // live: `ch` is at the line's current position
  for (let i = 0; i < L.sans.length; i++) {
    const s = L.sans[i];
    key += '|' + s;
    let r = PLAYED.get(key);
    if (r) live = false;
    else {
      if (!live) { ch = new Chess(L.pos[L.pos.length - 1]); live = true; }
      const m = playSan(ch, s);
      r = m ? { fen: ch.fen(), m } : { bad: true };
      if (PLAYED.size > 300000) PLAYED.clear();
      PLAYED.set(key, r);
    }
    if (r.bad) { L.bad = true; L.badAt = { ply: i + 1, san: s }; break; }
    L.pos.push(r.fen); L.mv.push(r.m);
  }
  L.n = L.mv.length - 1;
  return L;
}

/** "12…Nbd7" for the move at ply i of a line (also for a move that couldn't be played). */
export const moveLabel = (L, i, san) => plyNumber(L, i) + (isWhitePly(L, i) ? '.' : '\u2026') + san;

/** Position keys for every ply of a line (index 0 = start). */
export function posKeys(L) { prepare(L); return L.pk || (L.pk = L.pos.map(posKey)); }

/** Edge keys "positionKey+SAN" for each move (index 0 = ''). Used by Smart review. */
export function edgeKeys(L) {
  const k = posKeys(L);
  return L.ek || (L.ek = ['', ...L.mv.slice(1).map((m, i) => k[i] + m.san)]);
}

/** Move-number text for the first j plies of a line, e.g. "1.e4 e5 2.Nf3". */
export function pathText(L, j) {
  let h = '', num = L.num;
  for (let i = 1; i <= j; i++) {
    const w = ((i - 1) + (L.black ? 1 : 0)) % 2 === 0;
    if (w) h += num + '.'; else { if (i === 1) h += num + '…'; num++; }
    h += L.mv[i].san + ' ';
  }
  return h.trim() || 'Start position';
}

/** Is ply i (1-based) of a line a white move? */
export const isWhitePly = (L, i) => ((i - 1) + (L.black ? 1 : 0)) % 2 === 0;
/** Full-move number of ply i. */
export const plyNumber = (L, i) => L.num + Math.floor((i - 1 + (L.black ? 1 : 0)) / 2);

/**
 * Repertoire index for one colour: for every position, which moves the repertoire
 * plays/expects (moves: Map<posKey, Map<san,1>>), and which positions end a line.
 * Lines without a side are included for both colours.
 */
export function buildRepIndex(lines, color) {
  const moves = new Map(), ends = new Set();
  for (const l of lines) {
    if (l.side && l.side !== color) continue;
    const K = posKeys(l);
    for (let i = 0; i < l.n; i++) {
      let m = moves.get(K[i]);
      if (!m) moves.set(K[i], m = new Map());
      m.set(stripCheck(l.mv[i + 1].san), 1);
    }
    ends.add(K[l.n]);
  }
  return { moves, ends };
}

/**
 * Follow a game through the repertoire index. Returns {t:'ok'} if it never left,
 * {t:'dev'|'opp'|'end', ...} for the first point it left, or null if the game never
 * touched the repertoire (or has an illegal move).
 *   dev = I played a move my repertoire doesn't have
 *   opp = opponent played a move my repertoire doesn't cover
 *   end = the game continued past the end of one of my lines
 * g = {c:'w'|'b', m:'e4 e5 Nf3 ...'}
 */
export function analyzeGame(R, g) {
  const ch = new Chess(), mv = g.m.split(' ');
  let key = posKey(ch.fen());
  for (let i = 0; i < mv.length; i++) {
    const exp = R.moves.get(key), fb = ch.fen();
    let m = null; try { m = ch.move(mv[i]); } catch (e) { /* illegal move in the game data */ }
    if (!m) return null;
    if (exp && exp.has(stripCheck(m.san))) { key = posKey(ch.fen()); continue; }
    const mine = (i % 2 === 0) === (g.c === 'w');
    const t = exp ? (mine ? 'dev' : 'opp') : (R.ends.has(key) ? 'end' : null);
    if (!t) return null;
    return { t, key, fen: fb, ply: i, san: m.san, from: m.from, to: m.to, mine, exp: exp ? [...exp.keys()] : [] };
  }
  return { t: 'ok' };
}

/** Find the first line passing through a position key (optionally preferring a side). */
export function lineThrough(lines, key, side) {
  return (side && lines.find(l => l.side === side && posKeys(l).includes(key))) ||
    lines.find(l => posKeys(l).includes(key));
}

/**
 * Merge lines into a position graph per starting position:
 * Map<rootKey, {g: Map<posKey, Map<san, childKey>>, black, num, sd}>.
 */
export function buildGraph(lines, sd = '') {
  const roots = new Map();
  for (const l of lines) {
    const K = posKeys(l);
    let r = roots.get(K[0]);
    if (!r) roots.set(K[0], r = { g: new Map(), black: l.black, num: l.num, sd });
    for (let i = 0; i < l.n; i++) {
      let nd = r.g.get(K[i]);
      if (!nd) r.g.set(K[i], nd = new Map());
      nd.set(l.mv[i + 1].san, K[i + 1]);
    }
  }
  return roots;
}

/**
 * Spanning tree over a position graph from `key`. Transpositions into a position that
 * was already visited become `refs` instead of being expanded again.
 */
export function spanTree(g, key, vis = new Set([key]), d = 0) {
  const n = { key, kids: [], refs: [], d }, e = g.get(key);
  if (e) for (const [san, ck] of e) {
    if (vis.has(ck)) n.refs.push({ san, key: ck, d: d + 1 });
    else { vis.add(ck); const c = spanTree(g, ck, vis, d + 1); c.san = san; n.kids.push(c); }
  }
  return n;
}

/** A copy of a line cut down to its first m moves (cached positions dropped, new id). */
export function truncateLine(L, m) {
  const { pos, mv, pk, ek, n, black, num, bad, ...rest } = L;
  const sans = L.sans.slice(0, m);
  // same id formula as buildLines, so the line keeps its id after exporting and re-importing
  return { ...rest, sans, cm: L.cm.slice(0, m + 1), ar: L.ar.slice(0, m + 1), id: hid(L.side + (L.cn ?? L.name) + '|' + sans.join(' ')) };
}

/**
 * Remove moves from a repertoire. `removed` is a Set of edge keys (see edgeKeys): a move in a
 * given position, so the move disappears whatever move order reaches that position.
 * Lines through a removed move are cut just before it; a cut line that is now empty, a duplicate,
 * or the start of another line in the same chapter is dropped. Untouched lines are returned as is
 * (same objects and ids, so progress is kept). Returns {lines, changed: number of lines affected}.
 */
export function removeMoves(lines, removed) {
  if (!removed || !removed.size) return { lines, changed: 0 };
  let changed = 0;
  const out = [];
  for (const l of lines) {
    const ek = edgeKeys(l);
    let c = -1;
    for (let i = 1; i <= l.n; i++) if (removed.has(ek[i])) { c = i; break; }
    if (c < 0) { out.push(l); continue; }
    changed++;
    if (c > 1) { const t = truncateLine(l, c - 1); t.cut = true; out.push(t); }
  }
  const seen = new Set();
  const covered = t => {
    const s = t.sans.join(' ');
    return out.some(o => o !== t && o.g === t.g && o.sans.length > t.sans.length && o.sans.slice(0, t.sans.length).join(' ') === s);
  };
  return {
    changed,
    lines: out.filter(l => {
      if (!l.cut) return true;
      const k = l.g + '|' + l.sans.join(' ');
      if (seen.has(k) || covered(l)) return false;
      seen.add(k); delete l.cut; return true;
    }),
  };
}

/** How a removed line is stored next to removed moves (edge keys never contain ':'). */
export const lineKey = L => 'line:' + L.id;
/** A line's own moves: without the ones that came from following a transposition. */
const ownPlies = L => { prepare(L); return Math.min(L.tp ?? L.n, L.n); };

/**
 * Where a line branches off: the first of its own plies that no other line of that side has among its
 * own moves, or 0 if every move is in other lines too.
 */
export function branchPly(lines, L) {
  const others = new Set();
  for (const l of lines) if (l.id !== L.id && l.side === L.side) for (let i = 1, e = edgeKeys(l), n = ownPlies(l); i <= n; i++) others.add(e[i]);
  const ek = edgeKeys(L), n = ownPlies(L);
  for (let i = 1; i <= n; i++) if (!others.has(ek[i])) return i;
  return 0;
}

/**
 * Drop one line (key: see lineKey) and leave the others as they are. A line that stopped where it
 * transposed into the dropped one, past its branch, would lose its continuation: it gets those moves
 * as its own. `adds`: move paths added in the app ({cn, sans}); the start of the dropped line stays
 * when it was added again later.
 */
function dropLine(lines, key, adds) {
  const L = lines.find(l => lineKey(l) === key);
  if (!L) return lines;
  const kept = lines.filter(l => lineKey(l) !== key);
  const again = adds.filter(a => a.cn === L.cn && a.sans.length < L.sans.length && a.sans.every((s, i) => s === L.sans[i]))
    .reduce((n, a) => Math.max(n, a.sans.length), 0);
  if (again) return lines.flatMap(l => l === L ? [truncateLine(L, again)] : lineKey(l) === key ? [] : [l]);
  const b = branchPly(kept, L), K = posKeys(L);
  if (!b) return kept;
  const goesOn = new Set(kept.flatMap(l => posKeys(l).slice(0, -1)));
  for (let j = b; j < L.n; j++) {
    if (goesOn.has(K[j])) continue;
    const at = kept.findIndex(l => !l.bad && posKeys(l)[l.n] === K[j]);
    if (at < 0) continue;
    const { pos, mv, pk, ek, n, black, num, bad, badAt, ...m } = kept[at]; // the line keeps its id
    kept[at] = { ...m, sans: [...m.sans, ...L.sans.slice(j)], cm: [...m.cm, ...L.cm.slice(j + 1)], ar: [...m.ar, ...L.ar.slice(j + 1)] };
    break; // lines that get here later on follow this one
  }
  return kept;
}

/**
 * Apply one side's removals ([{k: edge key or line key}]) in the order they were made: a line may have
 * been cut short by a removed move before it was removed itself, or the other way round.
 */
export function applyRemovals(lines, removals, adds = []) {
  let moves = new Set();
  const cut = () => { lines = removeMoves(lines, moves).lines; moves = new Set(); };
  for (const { k } of removals) {
    if (k.startsWith('line:')) { cut(); lines = dropLine(lines, k, adds); } else moves.add(k);
  }
  cut();
  return lines;
}

/**
 * Follow transpositions. Repertoire tools such as Chess Tempo end a PGN branch where it reaches a
 * position that another branch already covers (e.g. 1.d4 e6 2.Bf4 d5 stops because 1.d4 d5 2.Bf4 e6
 * continues). For every line whose last position goes on elsewhere, append that continuation
 * (first known move at each step, i.e. the main line of the first line through the position)
 * until it really ends. The line keeps its id; L.tp = number of its own moves (the rest came from
 * a transposition). Lines that stop at an unreadable move are left alone. Mutates and returns lines.
 */
export function followTranspositions(lines) {
  const next = new Map(); // posKey -> first {l, i} that plays on from it
  for (const l of lines) {
    prepare(l);
    const K = posKeys(l);
    for (let i = 0; i < l.n; i++) if (!next.has(K[i])) next.set(K[i], { l, i });
  }
  for (const l of lines) {
    if (l.bad || !l.n || l.tp !== undefined) continue;
    const own = posKeys(l), seen = new Set(own), add = [];
    let K = own[l.n];
    while (next.has(K)) {
      const { l: s, i } = next.get(K);
      add.push({ san: s.mv[i + 1].san, cm: s.cm[i + 1] || '', ar: s.ar[i + 1] || '', fen: s.pos[i + 1], m: s.mv[i + 1] });
      K = posKeys(s)[i + 1];
      if (seen.has(K)) break; // never loop
      seen.add(K);
    }
    if (!add.length) continue;
    // the positions are already known from the lines the moves come from: no need to replay them
    const n = l.n;
    Object.assign(l, {
      tp: n, n: n + add.length,
      sans: [...l.sans.slice(0, n), ...add.map(a => a.san)],
      cm: [...l.cm.slice(0, n + 1), ...add.map(a => a.cm)],
      ar: [...l.ar.slice(0, n + 1), ...add.map(a => a.ar)],
      pos: [...l.pos.slice(0, n + 1), ...add.map(a => a.fen)],
      mv: [...l.mv.slice(0, n + 1), ...add.map(a => a.m)],
    });
    delete l.pk; delete l.ek;
  }
  return lines;
}
