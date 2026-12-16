// The Lichess tablebase (positions with up to 7 pieces): the exact result of a position and of every
// move from it. Used for endgame drills: "win this" / "hold the draw" against perfect defence.
// Categories are for the side to move: win, loss, draw, and with the 50-move rule in play
// cursed-win (a win, but a draw by the 50-move rule) and blessed-loss (likewise saved); maybe-* and
// unknown when the tablebase can't be sure.

export const TB_MAX = 7;
export const tbUrl = fen => 'https://tablebase.lichess.ovh/standard?fen=' + encodeURIComponent(fen);
/** Pieces on the board (kings and pawns included). */
export const menCount = fen => (fen.split(' ')[0].match(/[a-zA-Z]/g) || []).length;

/** What a category means in practice for the side to move: 'win' | 'draw' | 'loss' | null (unknown). */
export function outcome(cat) {
  if (cat === 'win' || cat === 'maybe-win') return 'win';
  if (cat === 'loss' || cat === 'maybe-loss') return 'loss';
  if (cat === 'draw' || cat === 'cursed-win' || cat === 'blessed-loss') return 'draw';
  return null;
}
const flip = { win: 'loss', loss: 'win', draw: 'draw' };

/** The tablebase answer, compact: {result (for the side to move), moves: [{uci, san, result (for the mover)}]}. */
export function parseTb(data) {
  return { result: outcome(data && data.category), moves: (data && data.moves || []).map(m => ({ uci: m.uci, san: m.san, result: flip[outcome(m.category)] || null })) };
}

/** The goal of a drill from its start position: 'win' (win this) or 'draw' (hold the draw); null if lost or unknown. */
export const goalOf = tb => tb.result === 'win' ? 'win' : tb.result === 'draw' ? 'draw' : null;

/**
 * Is your move good enough? tb: the answer for the position before it. A win must stay a win; a
 * draw must stay at least a draw. Returns {ok, result} (result: what the position is after it).
 */
export function judge(tb, uci, goal) {
  const m = tb.moves.find(x => x.uci === uci), result = m ? m.result : null;
  if (!result) return { ok: true, result: null }; // not known: give the benefit of the doubt
  return { ok: goal === 'win' ? result === 'win' : result !== 'loss', result };
}

/** The defender's reply: the tablebase's first move (the best for them). */
export const bestReply = tb => tb.moves[0] || null;
