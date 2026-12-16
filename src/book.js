// Opening book: the Lichess opening explorer (what's played in a position, how often, how it scores).
// Sources: Lichess players (your rating band and above, blitz/rapid/classical) or Masters.

export const RATING_BUCKETS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export const SPEEDS = ['blitz', 'rapid', 'classical'];
export const MIN_SHARE = 0.05; // "common" opponent replies: played in at least 5% of games

/** The rating band a rating falls in (the explorer groups ratings in these buckets). */
export const bucketFor = r => RATING_BUCKETS.filter(b => b <= (r || 0)).pop() || 0;
/** Your band and every band above it. */
export const ratingsFrom = r => RATING_BUCKETS.filter(b => b >= bucketFor(r));

export function explorerUrl(source, fen, { rating = 1600, moves = 15 } = {}) {
  const f = 'fen=' + encodeURIComponent(fen);
  if (source === 'masters') return 'https://explorer.lichess.ovh/masters?' + f + '&moves=' + moves + '&topGames=8';
  return 'https://explorer.lichess.ovh/lichess?variant=standard&' + f + '&speeds=' + SPEEDS.join(',') +
    '&ratings=' + ratingsFrom(rating).join(',') + '&moves=' + moves + '&topGames=0&recentGames=0';
}

/**
 * The explorer's answer, from the view of `side` ('w' | 'b'):
 * {total, opening: 'B12 Caro-Kann Defense' | '', moves: [{san, uci, n, share, w, d, l, score}]}
 * w/d/l are fractions (win/draw/loss for you); score = (w + d/2) for you.
 */
export function parseExplorer(data, side) {
  const moves = (data && data.moves || []).map(m => {
    const n = m.white + m.draws + m.black;
    const mine = side === 'b' ? m.black : m.white, theirs = side === 'b' ? m.white : m.black;
    return { san: m.san, uci: m.uci, n, w: n ? mine / n : 0, d: n ? m.draws / n : 0, l: n ? theirs / n : 0 };
  });
  const total = moves.reduce((s, m) => s + m.n, 0);
  for (const m of moves) { m.share = total ? m.n / total : 0; m.score = m.w + m.d / 2; }
  const op = data && data.opening, san = new Map(moves.map(m => [m.uci, m.san]));
  // the explorer's top games through this position (Masters): who played, the result, and the move they chose
  const games = (data && data.topGames || []).map(g => ({ id: g.id, white: (g.white && g.white.name) || '?', wr: g.white && g.white.rating, black: (g.black && g.black.name) || '?', br: g.black && g.black.rating,
    res: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½', year: g.year, san: san.get(g.uci) || '' }));
  return { total, opening: op ? (op.eco ? op.eco + ' ' : '') + op.name : '', moves, games };
}

/** The opponent's replies that are played often enough to prepare for. */
export const commonReplies = (moves, minShare = MIN_SHARE) => moves.filter(m => m.share >= minShare);

/** A player's rating for the book: the higher of their blitz and rapid rating (Lichess user JSON). */
export function ratingFromUser(user) {
  const p = (user && user.perfs) || {};
  const rs = ['blitz', 'rapid', 'classical'].map(k => p[k] && !p[k].prov && p[k].rating).filter(Boolean);
  return rs.length ? Math.max(...rs) : null;
}

/** Big numbers short: 1234 -> 1.2k, 2345678 -> 2.3M. */
export const shortCount = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
