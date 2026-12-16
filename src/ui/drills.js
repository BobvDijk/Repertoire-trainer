// Train: endgame drills against the Lichess tablebase. Win a won position, or hold a drawn one,
// against perfect defence. The essential endgames, plus small endgames from your own games.
import { $, esc, saveCards } from './dom.js';
import { A } from './state.js';
import { RV } from './games.js';
import { drawBoard, drawArrows, show } from './player.js';
import { PR, prStep } from './practice.js';
import { clearSel } from './board.js';
import { ESSENTIALS, gameDrills } from '../endgames.js';
import { tbUrl, parseTb, goalOf, judge, bestReply } from '../tablebase.js';
import { cardId, summary, dueList, recordRight, recordWrong } from '../cards.js';
import { gameOverText } from '../engine.js';
import { Chess } from '../../vendor/chess.mjs';
import { measure } from './timing.js';
import { lichessLink } from './record.js';

export const HOLD_MOVES = 12; // a draw is held after this many of your moves
const GAMES = 300;
const TB = new Map(); // fen -> parsed tablebase answer (for this session)
let D = null; // the drill on the board: {it, g, me, goal, miss, done, busy, moves, msg, queue, n}
let memo = { k: '', ds: [] };

function all() {
  const gs = RV.games.slice(0, GAMES), k = gs.length + ':' + (gs[0] ? gs[0].id : '');
  if (memo.k !== k) memo = { k, ds: gameDrills(gs) };
  return [...ESSENTIALS.map(e => ({ ...e, cid: cardId('endgame', e.id) })), ...memo.ds.map(d => ({ ...d, cid: cardId('endgame', d.id) }))];
}
export const drillCounts = () => summary(A.cards, all().map(d => d.cid));

export function drillHtml() {
  if (D && A.drill !== D) D = null; // the board went back to the line meanwhile
  return '<div id="dr"' + (D ? ' class="on"' : '') + '>' + inner() + '</div>';
}
function inner() {
  if (D) return '<div class="row"><b>' + esc(D.it.name) + '</b><span class="sub">' + (D.queue.length ? D.queue.length + ' more due' : 'last one due') + '</span></div>'
    + '<div id="drm" style="margin:8px 0">' + (D.msg || '') + '</div><div class="row">'
    + (D.done ? '<button id="drnext" class="p">Next</button>' : '<button id="drhint">Hint</button>')
    + (D.it.g ? '<a href="https://lichess.org/' + esc(D.it.g.id) + '/' + (D.it.g.c === 'w' ? 'white' : 'black') + '#' + D.it.ply + '" target="_blank" rel="noopener">Game on Lichess</a>' : '')
    + lichessLink() + '<button id="drstop">Stop</button></div>';
  const s = drillCounts();
  return '<div class="secr"><div><b>Endgame drills</b><div class="sub">' + (s.due + s.new) + ' due of ' + s.all + ' · against the Lichess tablebase</div></div>'
    + '<button id="drgo" style="padding:4px 12px;min-height:0"' + (s.due + s.new ? '' : ' disabled') + '>Drill</button></div>';
}
function render() { const old = $('#dr'); if (old) old.outerHTML = drillHtml(); else if ($('#train')) $('#train').insertAdjacentHTML('beforeend', drillHtml()); }
function msg(h) { if (D) D.msg = h; const m = $('#drm'); if (m) m.innerHTML = h; }

async function tb(fen) {
  if (TB.has(fen)) return TB.get(fen);
  const r = await fetch(tbUrl(fen));
  if (r.status === 429) throw new Error('Lichess asks to wait a minute');
  if (!r.ok) throw new Error('Lichess answered ' + r.status);
  const t = parseTb(await r.json()); TB.set(fen, t); return t;
}
const last = g => { const h = g.history({ verbose: true }); return h[h.length - 1] || null; };
const you = () => D.me === 'w' ? 'White' : 'Black';

export function startDrills() {
  const ds = all(), by = new Map(ds.map(d => [d.cid, d])), q = dueList(A.cards, ds.map(d => d.cid)).map(id => by.get(id));
  if (!q.length) return;
  clearTimeout(PR.t); PR.wait = false;
  D = { queue: q, n: 0 }; next();
}
async function next() {
  if (!D.queue.length) { stopDrills(); return; }
  Object.assign(D, { it: D.queue.shift(), miss: 0, done: false, busy: true, moves: 0, goal: null, msg: '', t0: Date.now() }); D.n++;
  D.g = new Chess(D.it.fen); D.me = D.g.turn();
  A.drill = D; A.preview = D; document.body.classList.add('puzzle');
  A.flip = D.me === 'b'; drawBoard(D.g.fen(), null); drawArrows('');
  render(); msg('Asking the tablebase…');
  const d = D;
  try {
    const t = await tb(d.g.fen()); if (A.drill !== d) return;
    d.goal = goalOf(t); d.busy = false;
    if (!d.goal) { d.done = true; render(); msg('The tablebase says this one is lost for you, so there’s nothing to drill. Next one.'); return; }
    msg('You’re ' + you() + ': <b>' + (d.goal === 'win' ? 'win this' : 'hold the draw') + '</b> against perfect defence.');
  } catch (e) { if (A.drill !== d) return; d.busy = false; d.done = true; render(); msg('Could not reach the Lichess tablebase: ' + esc(e.message) + '.'); }
}
export function stopDrills() {
  D = null; A.drill = null; document.body.classList.remove('puzzle');
  if (A.cur) { show(); prStep(); } else A.preview = false;
  render();
}
function saveSoon() { clearTimeout(A.et); A.et = setTimeout(saveCards, 500); }
function finish(ok, h) {
  if (!D.miss) { (ok ? recordRight : recordWrong)(A.cards, D.it.cid); saveSoon(); }
  D.done = true; measure('endgame', Date.now() - D.t0); render(); msg(h);
}
function ended() { // after any move: is the drill over?
  const g = D.g, t = gameOverText(g.fen()), lm = last(g);
  if (g.isCheckmate()) return g.turn() === D.me ? finish(false, '✗ Checkmated.') ?? true : finish(true, '✓ Checkmate!') ?? true;
  if (t || g.isThreefoldRepetition() || g.isDraw()) return D.goal === 'draw' ? finish(true, '✓ Drawn (' + esc(t || 'repetition') + '). Held!') ?? true : finish(false, '✗ ' + esc(t || 'Draw by repetition') + ': the win slipped away.') ?? true;
  if (D.goal === 'win' && lm && lm.color === D.me && lm.promotion) return finish(true, '✓ Promoted, and still winning: the rest is technique.') ?? true;
  if (D.goal === 'draw' && D.moves >= HOLD_MOVES) return finish(true, '✓ Held for ' + HOLD_MOVES + ' moves: that’s a draw.') ?? true;
  return false;
}
/** Your move on the board during a drill. */
export async function drillMove(cands) {
  clearSel();
  if (!D || A.drill !== D || D.done || D.busy || D.g.turn() !== D.me) return true;
  const m = cands.find(c => c.promotion === 'q') || cands[0], uci = m.from + m.to + (m.promotion || ''), d = D;
  d.busy = true;
  try {
    const before = await tb(d.g.fen()); if (A.drill !== d) return true;
    const j = judge(before, uci, d.goal);
    if (!j.ok) {
      d.busy = false;
      if (!d.miss) { recordWrong(A.cards, d.it.cid); saveSoon(); }
      d.miss++;
      msg('✗ ' + esc(m.san) + (d.goal === 'win' ? ' lets the win go (' + (j.result === 'loss' ? 'it even loses' : 'a draw now') + ')' : ' loses') + '. Try another move' + (d.miss > 1 ? ', or tap Hint.' : '.'));
      return true;
    }
    d.g.move(m.san); d.moves++; drawBoard(d.g.fen(), last(d.g));
    if (ended()) return true;
    msg('…');
    const t = await tb(d.g.fen()); if (A.drill !== d) return true;
    const r = bestReply(t);
    if (r) { d.g.move({ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4), promotion: r.uci[4] }); drawBoard(d.g.fen(), last(d.g)); }
    d.busy = false;
    if (ended()) return true;
    msg('Your move' + (r ? ' after ' + esc(r.san) : '') + ' · ' + (d.goal === 'win' ? 'win this' : 'hold the draw' + ' (' + (HOLD_MOVES - d.moves) + ' more moves)') + '.');
  } catch (e) { d.busy = false; msg('Could not reach the Lichess tablebase: ' + esc(e.message) + '. Try the move again.'); }
  return true;
}
async function hint() {
  const d = D; if (!d || d.done || d.busy) return;
  try {
    const t = await tb(d.g.fen()); if (A.drill !== d) return;
    const good = t.moves.find(x => judge(t, x.uci, d.goal).ok && x.result);
    if (!good) return;
    if (!d.miss) { recordWrong(A.cards, d.it.cid); saveSoon(); }
    d.miss = Math.max(1, d.miss);
    drawArrows('G' + good.uci.slice(0, 2) + good.uci.slice(2, 4)); msg('Try ' + esc(good.san) + '.');
  } catch (e) { msg('Could not reach the Lichess tablebase: ' + esc(e.message) + '.'); }
}
$('#train').addEventListener('click', e => {
  if (e.target.closest('#drgo')) startDrills();
  else if (!D) return;
  else if (e.target.closest('#drstop')) stopDrills();
  else if (e.target.closest('#drnext')) next();
  else if (e.target.closest('#drhint')) hint();
});
