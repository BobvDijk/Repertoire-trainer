// What's on the board, wherever you are (a repertoire line, a game in Games, a puzzle, a drill, a
// position played out): open it on the Lichess analysis board, or record a line from it (✚ Add line:
// play as many moves as you like, both sides, then add them to your repertoire in one go).
import { $, esc, note } from './dom.js';
import { A } from './state.js';
import { drawBoard, drawArrows, show } from './player.js';
import { clearSel } from './board.js';
import { PR, prStep, practicing } from './practice.js';
import { gameView } from './mistakes.js';
import { playFen } from './playout.js';
import { addPaths, rebuildAt, undoAdd } from './repertoire.js';
import { lichessAnalysisUrl } from '../review.js';
import { posKey } from '../position.js';
import { Chess } from '../../vendor/chess.mjs';

const START = new Chess().fen().split(' ')[0];
const small = 'style="padding:4px 12px;min-height:0"';

/**
 * The position on the board: {fen, side (whose repertoire), and how to add moves from it: L + at (a
 * line in your repertoire) or sans (the moves from the start, for a game position)}.
 */
export function boardNow() {
  if (A.rec) return { fen: A.rec.g.fen(), side: A.rec.side };
  if (A.puzzle) { const { g, m } = A.puzzle.p; return { fen: m.fen, side: g.c, sans: g.m.split(' ').slice(0, m.ply) }; }
  if (A.drill) return { fen: A.drill.g.fen(), side: A.drill.me };
  if (A.planCard) return { fen: A.planCard.it.f, side: A.planCard.it.s };
  if (A.play) return { fen: playFen(), side: A.cur ? A.cur.side : 'w' };
  const gv = gameView();
  if (gv) return { fen: gv.fen, side: gv.g.c, sans: gv.g.m.split(' ').slice(0, gv.k) };
  if (A.cur) return { fen: A.cur.pos[A.mi], side: A.cur.side || 'w', L: A.cur, at: A.mi };
  return null;
}
/** The Lichess analysis board for the position on the board. */
export const lichessNow = () => { const b = boardNow(); return b ? lichessAnalysisUrl(b.fen, b.side) : 'https://lichess.org/analysis'; };
// any "↗ Lichess" link (class lnow) opens the position on the board as it is when you tap it
document.addEventListener('click', e => { const a = e.target.closest('a.lnow'); if (a) a.href = lichessNow(); }, true);
export const lichessLink = (label = '↗ Lichess') => '<a class="btn lnow" href="https://lichess.org/analysis" target="_blank" rel="noopener" title="Open this position on the Lichess analysis board" ' + small + '>' + label + '</a>';
export const addLineButton = (label = '✚ Add line') => '<button class="recgo" ' + small + ' title="Play several moves on the board, then add them to your repertoire in one go">' + label + '</button>';

/**
 * Where moves from this position go: a line in your repertoire (L), the moves from the start of
 * L's chapter to here (base), or null with the reason.
 */
export function targetFor(b, lines) {
  if (b.L) return { L: b.L, base: b.L.sans.slice(0, b.at) };
  if (!b.sans) return { why: 'Moves can only be added from a repertoire line or a position from your games.' };
  // a game position: the chapter of the line that follows the game longest (from the usual start)
  let best = null, bestN = -1;
  for (const l of lines) {
    if ((l.side || 'w') !== b.side || l.pos[0].split(' ')[0] !== START) continue;
    let n = 0; while (n < b.sans.length && n < l.sans.length && l.sans[n] === b.sans[n]) n++;
    if (n > bestN) { best = l; bestN = n; }
  }
  if (!best) return { why: 'Load your ' + (b.side === 'b' ? 'Black' : 'White') + ' repertoire first.' };
  return { L: best, base: b.sans.slice() };
}

/* ---------- recording a line ---------- */
export function startRecording(first) {
  const b = boardNow(); if (!b) return;
  const t = targetFor(b, A.lines);
  if (!t.L) { recCard('<span>' + esc(t.why) + '</span> <button id="recx" ' + small + '>OK</button>'); return; }
  if (A.playing) { A.playing = false; clearTimeout(A.timer); }
  clearTimeout(PR.t); PR.wait = false; // practice waits
  const g = new Chess(b.fen);
  A.rec = { side: b.side, L: t.L, base: t.base, start: b.fen, g, moves: [], flip: A.flip };
  A.preview = A.rec; document.body.classList.add('rec');
  if (first) { try { g.move(first); A.rec.moves.push(g.history().pop()); } catch (e) { /* not legal here */ } }
  draw();
  try { $('#rec').scrollIntoView({ block: 'nearest' }); } catch (e) { /* old browsers */ }
}
function draw() {
  const R = A.rec, h = R.g.history({ verbose: true }), last = h[h.length - 1] || null;
  drawBoard(R.g.fen(), last); drawArrows('');
  // the moves recorded so far, numbered from the start position
  const start = new Chess(R.start), white0 = start.turn() === 'w', n0 = +R.start.split(' ')[5] || 1;
  const txt = R.moves.map((s, i) => { const w = (i % 2 === 0) === white0, num = n0 + Math.floor((i + (white0 ? 0 : 1)) / 2); return (w ? num + '.' : i === 0 ? num + '…' : '') + s; }).join(' ');
  recCard('<div class="row"><b>✚ Add a line</b><span class="sub">to your ' + (R.side === 'b' ? 'Black' : 'White') + ' repertoire</span></div>'
    + '<div id="recmv" style="margin:6px 0">' + (txt ? esc(txt) : '<span class="sub">Play the moves on the board, for both sides.</span>') + '</div>'
    + '<div class="row"><button id="recsave" class="p" ' + small + (R.moves.length ? '' : ' disabled') + '>Add ' + (R.moves.length === 1 ? '1 move' : R.moves.length + ' moves') + '</button>'
    + '<button id="recback" ' + small + (R.moves.length ? '' : ' disabled') + '>Take back</button><button id="reccancel" ' + small + '>Cancel</button></div>');
}
export function recCard(h) { const c = $('#rec'); c.innerHTML = h; c.classList.remove('hide'); }
export const hideCard = () => $('#rec').classList.add('hide');
/** A move on the board while recording. */
export function recMove(cands) {
  clearSel();
  const R = A.rec, m = cands.find(c => c.promotion === 'q') || cands[0];
  R.g.move(m.san); R.moves.push(R.g.history().pop()); draw();
  return true;
}
/** Stop recording without adding anything (show(): the board goes back to the line). */
export function endRecording() { if (!A.rec) return; A.rec = null; document.body.classList.remove('rec'); hideCard(); }
function cancel() { const had = A.rec; endRecording(); if (had && A.cur) { show(); if (practicing()) prStep(); } }
function saveLine() {
  const R = A.rec; if (!R || !R.moves.length) return;
  const path = [...R.base, ...R.moves], c = new Chess(R.L.pos[0]);
  try { for (const s of path) c.move(s); } catch (e) { recCard('That line doesn’t fit the chapter it would go in. <button id="recx" ' + small + '>OK</button>'); return; }
  A.rec = null; document.body.classList.remove('rec');
  addPaths(R.L, 0, [path]);
  rebuildAt(posKey(c.fen()));
  const msg = 'Added ' + (R.moves.length === 1 ? '1 move' : R.moves.length + ' moves') + ' to your ' + (R.side === 'b' ? 'Black' : 'White') + ' repertoire.';
  note(msg + ' <button id="addundo" ' + small + '>Undo</button>');
  recCard('<span>' + msg + '</span> <button id="recundo" ' + small + '>Undo</button><button id="recx" ' + small + '>OK</button>');
}
document.addEventListener('click', e => {
  if (e.target.closest('.recgo')) { startRecording(); return; }
  if (e.target.closest('#recfrom') && A.PEND && A.PEND.L === A.cur && A.PEND.mi === A.mi) { const s = A.PEND.m.san; A.PEND = null; startRecording(s); return; }
  if (!e.target.closest('#rec')) return;
  if (e.target.closest('#recsave')) saveLine();
  else if (e.target.closest('#recback') && A.rec && A.rec.moves.length) { A.rec.g.undo(); A.rec.moves.pop(); draw(); }
  else if (e.target.closest('#reccancel')) cancel();
  else if (e.target.closest('#recundo')) { undoAdd(); hideCard(); }
  else if (e.target.closest('#recx')) hideCard();
});
