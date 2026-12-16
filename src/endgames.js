// Endgames: what kind of endgame a position is (by material), the endgames your games reached and
// how you did in them, and which endgames each of your openings leads to.
import { phaseOf, gameMistakes, gamePositions, openingFamily } from './analysis.js';

const ORDER = 'QRBN';
/** The pieces (no kings or pawns) of each side, strongest first, and their pawns: {w: 'RB', b: 'R', pw, pb}. */
export function material(fen) {
  const board = fen.split(' ')[0], side = up => ORDER.split('').map(p => (board.match(new RegExp(up ? p : p.toLowerCase(), 'g')) || []).map(() => p).join('')).join('');
  return { w: side(true), b: side(false), pw: (board.match(/P/g) || []).length, pb: (board.match(/p/g) || []).length };
}
const NAME = { '': 'Pawn endgame', R: 'Rook endgame', Q: 'Queen endgame', N: 'Knight endgame', RR: 'Double rook endgame', QR: 'Queen and rook endgame' };
const PIECE = { Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const minor = s => /^[BN]+$/.test(s);
/** Squares' colour (light/dark) of the bishops in a FEN, for opposite-coloured bishops. */
function bishopColours(fen) {
  const out = { w: [], b: [] }; let r = 0;
  for (const row of fen.split(' ')[0].split('/')) {
    let f = 0;
    for (const ch of row) { if (/\d/.test(ch)) { f += +ch; continue; } if (ch === 'B' || ch === 'b') out[ch === 'B' ? 'w' : 'b'].push((r + f) % 2); f++; }
    r++;
  }
  return out;
}
/** The kind of endgame: "Rook endgame", "Bishop vs knight", "Rook vs minor piece", "Opposite-coloured bishops", ... */
export function endgameType(fen) {
  const { w, b } = material(fen);
  if (w === b) {
    if (w === 'B') { const c = bishopColours(fen); return c.w[0] !== c.b[0] ? 'Opposite-coloured bishops' : 'Bishop endgame'; }
    return NAME[w] || 'Endgame with ' + w.split('').map(p => PIECE[p]).join(', ') + ' each';
  }
  if (minor(w) && minor(b) && w.length === 1 && b.length === 1) return 'Bishop vs knight';
  if (minor(w) && minor(b)) return 'Minor piece endgame';
  if ((w === 'R' && minor(b) && b.length === 1) || (b === 'R' && minor(w) && w.length === 1)) return 'Rook vs minor piece';
  if ((w === '' && b.length === 1) || (b === '' && w.length === 1)) return PIECE[(w || b)][0].toUpperCase() + PIECE[(w || b)].slice(1) + ' vs pawns';
  if ((w === 'Q' && b === 'R') || (b === 'Q' && w === 'R')) return 'Queen vs rook';
  if (/^R[BN]$/.test(w) && b === 'R' || /^R[BN]$/.test(b) && w === 'R') return 'Rook and minor vs rook';
  if (/^R[BN]$/.test(w) && /^R[BN]$/.test(b)) return 'Rook and minor piece endgame';
  return 'Other (' + (w || '–') + ' v ' + (b || '–') + ')';
}

/** Where a game reached the endgame: {ply, fen, type}, or null if it never did. */
export function gameEndgame(g) {
  const ps = gamePositions(g.m);
  for (let k = 1; k < ps.length; k++) if (phaseOf(ps[k], k) === 'endgame') return { ply: k, fen: ps[k], type: endgameType(ps[k]) };
  return null;
}

const POINTS = { w: 1, d: 0.5, l: 0 };
/**
 * Your endgames by type: [{type, games: [{g, ply, fen}], score (your points per game), mistakes,
 * lost (expected points your endgame mistakes cost per analysed game, or null without analysis)}],
 * the most common first. Also byOpening: [{opening, games, types: [[type, n], ...]}].
 */
export function endgameStats(games) {
  const by = new Map(), ops = new Map();
  for (const g of games) {
    const e = gameEndgame(g); if (!e) continue;
    const t = by.get(e.type) || { type: e.type, games: [], pts: 0, mistakes: 0, sum: 0, an: 0 }; by.set(e.type, t);
    t.games.push({ g, ply: e.ply, fen: e.fen }); t.pts += POINTS[g.res] ?? 0;
    if (g.ev && g.ev.length) {
      t.an++;
      for (const m of gameMistakes(g, 'inaccuracy')) if (m.ply >= e.ply) { t.sum += m.drop / 2; if (m.kind !== 'inaccuracy') t.mistakes++; }
    }
    const op = openingFamily(g.op), o = ops.get(op) || { opening: op, games: 0, types: new Map() }; ops.set(op, o);
    o.games++; o.types.set(e.type, (o.types.get(e.type) || 0) + 1);
  }
  const types = [...by.values()].map(t => ({ type: t.type, games: t.games, score: Math.round(100 * t.pts / t.games.length) / 100, mistakes: t.mistakes,
    lost: t.an ? Math.round(100 * t.sum / t.an) / 100 : null })).sort((a, b) => b.games.length - a.games.length || a.type.localeCompare(b.type));
  const byOpening = [...ops.values()].map(o => ({ opening: o.opening, games: o.games, types: [...o.types.entries()].sort((a, b) => b[1] - a[1]) }))
    .sort((a, b) => b.games - a.games || a.opening.localeCompare(b.opening));
  return { types, byOpening };
}
