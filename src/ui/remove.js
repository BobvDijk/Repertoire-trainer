// Removing from your repertoire: the move on the board (with everything after it) in Repertoire, Train and
// Games, or the whole line you're on. Two taps, with Undo; stored next to the PGN (RM in repertoire.js).
import { $, esc } from './dom.js';
import { A } from './state.js';
import { PR, prStep, practicing } from './practice.js';
import { gameView, showGame } from './mistakes.js';
import { resumePuzzle } from './puzzles.js';
import { recCard, hideCard } from './record.js';
import { removeFrom, repFor, undoRemove } from './repertoire.js';
import { branchPly, edgeKeys, lineKey, moveLabel, posKey, posKeys, stripCheck } from '../position.js';
import { gamePositions } from '../analysis.js';
import { Chess } from '../../vendor/chess.mjs';

const small = 'style="padding:4px 12px;min-height:0"';
const TEXT = { move: '\ud83d\uddd1 Remove move', line: '\ud83d\uddd1 Remove line' };
const colour = sd => sd === 'b' ? 'Black' : 'White';

/** The last move on the board, if your repertoire has it: {side, k: edge key, label, to: position before it}. */
function moveNow() {
  if (A.rec || A.drill || A.planCard || A.play) return null;
  const gv = A.puzzle ? { g: A.puzzle.p.g, k: A.puzzle.p.m.ply } : gameView();
  if (!gv) {
    if (!A.cur || A.mi < 1) return null;
    return { side: A.cur.side, k: edgeKeys(A.cur)[A.mi], label: moveLabel(A.cur, A.mi, A.cur.mv[A.mi].san), to: posKeys(A.cur)[A.mi - 1] };
  }
  if (gv.k < 1) return null;
  const fen = gamePositions(gv.g.m)[gv.k - 1]; let m;
  try { m = new Chess(fen).move(gv.g.m.split(' ')[gv.k - 1]); } catch (e) { return null; }
  const to = posKey(fen), has = repFor(gv.g.c).moves.get(to);
  if (!has || !has.has(stripCheck(m.san))) return null;
  return { side: gv.g.c, k: to + m.san, label: Math.ceil(gv.k / 2) + (gv.k % 2 ? '.' : '\u2026') + m.san, to };
}
/** The line you're on: {side, k: line key, L, label, ask, to: position where it branches off}. */
function lineNow() {
  if (!A.cur || A.rec || A.puzzle || A.drill || A.planCard || A.play || gameView()) return null;
  const L = A.cur, b = branchPly(A.lines, L), from = b ? ' from ' + moveLabel(L, b, L.mv[b].san) : '';
  // practice: don't give away a move you haven't played yet
  return { side: L.side, k: lineKey(L), L, label: 'the line' + from, ask: 'line' + (practicing() && b > A.mi ? '' : from), to: posKeys(L)[Math.max(0, b - 1)] };
}

/** "Remove move" for the position on the board (a game or a puzzle), or '' if the move isn't in your repertoire. */
export const removeButton = () => moveNow() ? '<button class="rmgo" ' + small + ' title="Remove the last move on the board, and everything after it, from your repertoire">' + TEXT.move + '</button>' : '';

/** Forget a first tap (the position changed). */
export function disarmRemove() {
  if (!A.rmArm) return;
  const { b, t, what } = A.rmArm; clearTimeout(t); A.rmArm = null; b.textContent = TEXT[what];
}
/** Another position on the board: which buttons apply. */
export function removeSync() {
  disarmRemove();
  $('#rmmv').disabled = A.mi < 1;
  $('#prrm').classList.toggle('hide', A.mi < 1);
}

// Removing rebuilds the repertoire, which puts a line on the board: keep a game or puzzle that was there.
function keepView(f) {
  const gv = gameView(), pz = A.puzzle;
  f();
  if (!A.lines.length) return;
  if (pz) resumePuzzle(pz); else if (gv) showGame(gv.g, gv.k);
}

function tap(b) {
  const what = b.classList.contains('rmline') ? 'line' : 'move', x = what === 'line' ? lineNow() : moveNow();
  if (!x) return;
  if (!A.rmArm || A.rmArm.b !== b || A.rmArm.k !== x.k) {
    disarmRemove();
    const n = what === 'move' ? A.lines.filter(l => l.side === x.side && edgeKeys(l).includes(x.k)).length : 0;
    b.textContent = 'Remove ' + (n ? x.label + ' (' + n + ' line' + (n > 1 ? 's' : '') + ')' : x.ask) + '? Tap again';
    if (practicing()) clearTimeout(PR.t); // don't move on while you decide
    A.rmArm = { b, k: x.k, what, t: setTimeout(() => { disarmRemove(); if (practicing() && !PR.wait) prStep(); }, 4000) };
    return;
  }
  disarmRemove();
  const msg = 'Removed ' + esc(x.label) + ' from your ' + colour(x.side) + ' repertoire. ', inEx = !!b.closest('#ex');
  hideCard();
  keepView(() => removeFrom(x.side, x, x.to, inEx ? msg + '<button id="rmundo" style="padding:3px 12px;min-height:0;font-size:13px">Undo</button>' : ''));
  if (!inEx) recCard('<span>' + msg + '</span><button id="rmundo2" ' + small + '>Undo</button> <button id="recx" ' + small + '>OK</button>');
}
document.addEventListener('click', e => {
  const b = e.target.closest('.rmgo,.rmline');
  if (b) tap(b);
  else if (e.target.closest('#rmundo')) undoRemove(label => 'Restored ' + esc(label) + '.');
  else if (e.target.closest('#rmundo2')) { hideCard(); keepView(() => undoRemove()); }
});
