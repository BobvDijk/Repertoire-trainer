// Practice: the app plays the opponent, you play your own moves.
import { $, S, saveCards } from './dom.js';
import { A } from './state.js';
import { base, drawArrows, drawMoves, fx, jumpTo, nextLine, setPlay, setPool, show } from './player.js';
import { clearSel } from './board.js';
import { edgeKeys, isWhitePly, moveLabel, posKeys } from '../position.js';
import { recordMistake, recordReview } from '../smart.js';
import { setTab } from './tree.js';
import { secFromMode } from './sections.js';
import { measure } from './timing.js';

/* ---------- practice: the app plays the opponent, you play your own moves ---------- */
export const PR = { wait: false, miss: 0, right: 0, wrong: 0, t: null };
export function practicing() { return S.mode === 'practice' && !A.peek && !A.puzzle && !A.planCard && !A.play && !A.drill && !A.rec && !(A.QZ && A.QZ.on); }
export const myPly = (L, i) => isWhitePly(L, i) === (L.side !== 'b');
const prMsg = t => { $('#prm').textContent = t; };
function prScore() { $('#prs').textContent = PR.right + ' right' + (PR.wrong ? ' · ' + PR.wrong + ' to work on' : ''); }
function cardsChanged() { clearTimeout(A.et); A.et = setTimeout(saveCards, 500); }
export function applyMode() {
  if (S.mode !== 'practice') A.peek = null;
  const on = S.mode === 'practice' && !A.peek;
  document.body.classList.toggle('practice', on); document.body.classList.toggle('peek', !!A.peek);
  $('#pr').classList.toggle('hide', S.mode !== 'practice');
  $('#prpeek').textContent = A.peek ? '\u25b6 Back to practice' : '\ud83d\udd0d Look around';
  if (A.peek) $('#prshow').classList.add('hide');
  if (on) {
    if (A.playing) setPlay(false);
    if (A.TAB !== 'moves') setTab('moves');
    prScore();
    const panel = $('#player > div:last-child'); // on phones: bring the practice card into view
    if (panel && panel.scrollHeight > panel.clientHeight + 1) panel.scrollTop = 0;
  } else { clearTimeout(PR.t); PR.wait = false; }
  secFromMode();
}
// Next step in the current line: play the opponent's move, wait for yours, or finish the line.
export function prStep() {
  clearTimeout(PR.t); PR.wait = false;
  if (!practicing() || !A.cur) return;
  $('#prshow').classList.add('hide'); $('#prall').classList.toggle('hide', !A.anchor);
  const i = A.mi + 1;
  if (i > A.cur.n) {
    $('#prx').classList.add('hide');
    prMsg('✓ Line complete' + (A.cur.bad ? ' (the PGN line stops here)' : '') + '. Next line…');
    PR.t = setTimeout(() => { if (!nextLine(true)) prMsg('✓ Nothing due right now. Come back later, or pick another chapter.'); }, Math.max(1200, S.pau * 1000));
    return;
  }
  if (!myPly(A.cur, i)) { // the opponent's move
    prMsg('…');
    PR.t = setTimeout(() => { A.mi = i; recordReview(A.cards, edgeKeys(A.cur)[A.mi]); cardsChanged(); show(true); prStep(); }, A.mi ? 600 : 900);
    return;
  }
  PR.wait = true; PR.miss = 0; PR.t0 = Date.now();
  $('#prshow').classList.remove('hide');
  prMsg('Your move' + (A.mi ? ' after ' + moveLabel(A.cur, A.mi, A.cur.mv[A.mi].san) : '') + '.');
}
function prRight(L, i) {
  if (!PR.miss) { recordReview(A.cards, edgeKeys(L)[i]); cardsChanged(); PR.right++; prScore(); measure('move', Date.now() - PR.t0); }
}
function prWrong() {
  if (!PR.miss) { recordMistake(A.cards, edgeKeys(A.cur)[A.mi + 1]); cardsChanged(); PR.wrong++; prScore(); }
  PR.miss++;
}
// The move you made (cands: the legal moves from the square you moved from to the square you chose).
export function prMove(cands) {
  clearSel();
  const i = A.mi + 1, sans = cands.map(m => m.san);
  if (sans.includes(A.cur.mv[i].san)) { prRight(A.cur, i); A.mi = i; show(); fx(A.cur.mv[A.mi]); prStep(); return true; }
  // another move your repertoire has here: carry on in that line
  const K = posKeys(A.cur)[A.mi];
  for (const src of [A.pool, base()]) for (const l of src) {
    if (l === A.cur || l.side !== A.cur.side) continue;
    const j = posKeys(l).indexOf(K);
    if (j >= 0 && j < l.n && sans.includes(l.mv[j + 1].san)) { prRight(l, j + 1); jumpTo(l, j + 1); fx(l.mv[j + 1]); return true; }
  }
  prWrong();
  prMsg('✗ ' + cands[0].san + ' isn’t your move here. Try again' + (PR.miss > 1 ? ', or tap Show move.' : '.'));
  return true;
}
$('#prshow').onclick = () => {
  if (!PR.wait) return;
  const m = A.cur.mv[A.mi + 1];
  prWrong();
  drawArrows('G' + m.from + m.to); prMsg('Play ' + m.san + ' to go on.');
};
$('#prskip').onclick = () => { clearTimeout(PR.t); if (A.peek) { A.peek = null; applyMode(); } nextLine(); };
// Look around: practice pauses and everything from view mode is there (tree, book, explore, engine, Lichess);
// Back to practice picks the line up where you left it.
$('#prpeek').onclick = () => {
  if (!A.cur) return;
  if (!A.peek) {
    clearTimeout(PR.t); PR.wait = false;
    A.peek = { L: A.cur, mi: A.mi };
    applyMode(); prMsg('Practice paused: look around as much as you like.');
    drawMoves(); show();
  } else {
    const back = A.peek; A.peek = null; applyMode();
    jumpTo(back.L, back.mi);
  }
};
$('#prall').onclick = () => { clearTimeout(PR.t); setPool(A.baseCi); };
applyMode();
