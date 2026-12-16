// Lichess game review: fetch URL, NDJSON parsing, merging, and grouping of the
// points where games left the repertoire.
import { analyzeGame } from './position.js';
import { fromLichessAnalysis } from './analysis.js';

/** Lichess analysis board for a position (FEN), turned to `side` ('w' | 'b'). No account needed. */
export const lichessAnalysisUrl = (fen, side) =>
  'https://lichess.org/analysis/' + fen.trim().replace(/ +/g, '_') + '?color=' + (side === 'b' ? 'black' : 'white');

/** The Maia bots on Lichess (human-like play at a rating, by the Maia team). */
export const MAIA_BOTS = [['maia1', 1100], ['maia5', 1500], ['maia9', 1900]];
/**
 * Lichess's challenge dialog, filled in: play `bot` from `fen` as `side` ('w' | 'b'), casual, with a
 * clock (minutes + increment). You can change the clock there before sending the challenge.
 */
export function lichessChallengeUrl(bot, fen, side, { minutes = 10, increment = 5 } = {}) {
  const q = new URLSearchParams({ user: bot, fen, color: side === 'b' ? 'black' : 'white', minutesPerSide: String(minutes), increment: String(increment), gameMode: 'casual' });
  return 'https://lichess.org/?' + q + '#friend';
}

export function lichessGamesUrl(user, max, since = 0) {
  return 'https://lichess.org/api/games/user/' + encodeURIComponent(user) +
    '?moves=true&tags=false&clocks=true&evals=true&opening=true&max=' + max +
    (since ? '&since=' + (since + 1) : '');
}

/**
 * Parse the Lichess NDJSON export into compact games for `user`:
 * {id, c:'w'|'b', m:'e4 e5 ...', t:createdAt, res:'w'|'d'|'l', sp: speed, tc: [initial, increment] (s),
 *  op: opening name, rt: your rating, and when Lichess has them: ck: clock after each move (s),
 *  ev: evaluations (see analysis.js), bs: {ply: best move (UCI)}, acc: your accuracy}.
 * Skips variants and games without moves. Returns {games, last} where last = newest createdAt seen.
 */
export function parseLichessGames(ndjson, user, last = 0) {
  const games = [], lc = user.toLowerCase();
  for (const ln of ndjson.split('\n')) {
    if (!ln.trim()) continue;
    let j; try { j = JSON.parse(ln); } catch (e) { continue; }
    if (j.variant !== 'standard' || !j.moves) continue;
    const nm = p => p && p.user && p.user.name.toLowerCase();
    const w = nm(j.players.white) === lc;
    if (!w && nm(j.players.black) !== lc) continue;
    const me = w ? j.players.white : j.players.black;
    const g = { id: j.id, a: lc, c: w ? 'w' : 'b', m: j.moves, t: j.createdAt,
      res: !j.winner ? 'd' : ((j.winner === 'white') === w ? 'w' : 'l') };
    if (j.speed) g.sp = j.speed;
    if (j.clock) g.tc = [j.clock.initial, j.clock.increment];
    if (j.opening && j.opening.name) g.op = j.opening.name;
    if (me.rating) g.rt = me.rating;
    if (Array.isArray(j.clocks) && j.clocks.length) g.ck = j.clocks.map(c => Math.round(c / 100));
    if (Array.isArray(j.analysis) && j.analysis.length) {
      const { ev, bs } = fromLichessAnalysis(j.analysis);
      g.ev = ev; if (Object.keys(bs).length) g.bs = bs;
      if (me.analysis && me.analysis.accuracy !== undefined) g.acc = me.analysis.accuracy;
    }
    games.push(g);
    last = Math.max(last, j.createdAt);
  }
  return { games, last };
}

/**
 * Add new games to stored ones (newest first, capped). Deduplicated by account + game id, so a
 * game between two of your own accounts is kept once for each side.
 */
export const gameKey = g => (g.a || '') + ':' + g.id;
export function mergeGames(old, add, cap = 3000, detail = 400) {
  const ids = new Set(old.map(gameKey));
  return trimDetail(add.filter(g => !ids.has(gameKey(g))).concat(old).sort((a, b) => b.t - a.t).slice(0, cap), detail);
}
/** Keep evaluations and clocks for the newest `detail` games only (they take most of the space). */
export function trimDetail(games, detail = 400) {
  return games.map((g, i) => i < detail || !(g.ev || g.ck || g.bs) ? g : (({ ev, ck, bs, ...rest }) => rest)(g));
}

/** "1.e4 e5 2.Nf3" for the first n plies of a game. */
export const gameText = (mv, n) =>
  mv.slice(0, n).map((s, i) => (i % 2 ? '' : (i / 2 + 1) + '.') + s).join(' ') || 'start position';

/**
 * Analyse games against the repertoire. repFor(color) returns a buildRepIndex result.
 * Returns {checked, ok, rows:{dev,opp,end}} with rows grouped by position+move and sorted
 * by frequency: {r: analysis, c, id, n, w, d, l, ids: game keys, txt}.
 */
export function summarize(games, repFor) {
  const A = { dev: {}, opp: {}, end: {} };
  let ok = 0, checked = 0;
  for (const g of games) {
    const r = analyzeGame(repFor(g.c), g);
    if (!r) continue;
    checked++;
    if (r.t === 'ok') { ok++; continue; }
    const k = r.key + '|' + r.san;
    const o = A[r.t][k] || (A[r.t][k] = { r, c: g.c, id: g.id, a: g.a, n: 0, w: 0, d: 0, l: 0, ids: [], txt: gameText(g.m.split(' '), r.ply) });
    o.n++; o[g.res]++; o.ids.push(gameKey(g));
  }
  const rows = {};
  for (const t of ['dev', 'opp', 'end']) rows[t] = Object.values(A[t]).sort((x, y) => y.n - x.n);
  return { checked, ok, rows };
}

/** Minimum time between automatic checks, so switching apps back and forth doesn't hammer Lichess. */
export const AUTO_CHECK_GAP = 5 * 60e3;

/** Should the app quietly check Lichess for new games now? */
export function shouldAutoCheck({ user, online, lastCheck = 0, now = Date.now() }) {
  return !!user && online !== false && now - lastCheck >= AUTO_CHECK_GAP;
}

/** Games not marked as reviewed (reviewed = Set of gameKey). */
export const toReview = (games, reviewed) => games.filter(g => !reviewed.has(gameKey(g)));

/** Keep the reviewed list from growing without end: the most recently added keys win. */
export const capReviewed = (keys, max = 5000) => keys.slice(-max);

/** Games to fetch: the last 20 when an account is first linked, everything new (up to 100) after that. */
export const FIRST_FETCH = 20, CHECK_MAX = 100;
export const fetchMax = acc => acc.last ? CHECK_MAX : FIRST_FETCH;

/* ---------- several Lichess accounts ---------- */

/** Newest game time (createdAt ms), 0 without games. */
export const newestGame = games => games.reduce((m, g) => Math.max(m, g.t || 0), 0);

/**
 * Saved review state from older versions -> current shape:
 *  - single username {u, last, games} -> {accs: [{u, last}], games tagged with their account}
 *  - "new since mark" {mark, viewed} -> reviewed: keys of games played up to the mark
 */
export function migrateReview(saved) {
  const s = { ...saved };
  if (!Array.isArray(s.accs)) {
    s.accs = s.u ? [{ u: s.u, last: s.last || 0 }] : [];
    const a = (s.u || '').toLowerCase();
    s.games = (s.games || []).map(g => (g.a ? g : { ...g, a }));
  }
  if (!Array.isArray(s.reviewed)) s.reviewed = s.mark ? (s.games || []).filter(g => g.t <= s.mark).map(gameKey) : [];
  if (s.view === 'new') s.view = 'review';
  delete s.u; delete s.last; delete s.mark; delete s.viewed; delete s.auto;
  return s;
}

/** Add a username (case-insensitive, no duplicates). Returns the new list, or null if already there. */
export function addAccount(accs, u) {
  u = (u || '').trim();
  if (!u || accs.some(x => x.u.toLowerCase() === u.toLowerCase())) return null;
  return [...accs, { u, last: 0 }];
}

/** Remove a username and its games. */
export function removeAccount({ accs, games }, u) {
  const lc = u.toLowerCase();
  return { accs: accs.filter(x => x.u.toLowerCase() !== lc), games: games.filter(g => g.a !== lc) };
}
