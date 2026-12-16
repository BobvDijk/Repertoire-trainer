// Moving pieces on the board (tap or drag) and the settings controls.
import { $, S, note, save, saveCards, savePos, saveSeen, seen, seenPos, store } from './dom.js';
import { A } from './state.js';
import { Chess } from '../../vendor/chess.mjs';
import { PR, applyMode, prMove, practicing } from './practice.js';
import * as Q from '../quiz.js';
import { base, jumpTo, loadLine, mkOrder, nextLine, prevLine, setPlay, setPool, show, step, tick } from './player.js';
import { posKey, posKeys } from '../position.js';
import { qzDone } from './games.js';
import { puzzleMove } from './puzzles.js';
import { playFen, playMove } from './playout.js';
import { drillMove } from './drills.js';
import { recMove } from './record.js';
import { unlockAudio } from '../effects.js';

/* ---------- moving pieces: tap a piece then a square, or drag it ---------- */
export function clearSel() { A.sel = null; $('#board').querySelectorAll('.sel,.tgt,.cap,.over').forEach(x => x.classList.remove('sel', 'tgt', 'cap', 'over')); }
const boardFen = () => A.rec ? A.rec.g.fen() : A.puzzle ? A.puzzle.p.m.fen : A.drill ? A.drill.g.fen() : A.play ? playFen() : A.cur.pos[A.mi]; // a puzzle (Train) or the line
// Select a piece and show where it can go. Returns false if it has no legal moves.
function selectSq(s) {
  clearSel();
  const b = $('#board'), mv = new Chess(boardFen()).moves({ square: s, verbose: true });
  if (!mv.length) return false;
  A.sel = s; b.querySelector('[data-s="' + s + '"]').classList.add('sel');
  mv.forEach(m => { const t = b.querySelector('[data-s="' + m.to + '"]'); if (t) { t.classList.add('tgt'); if (m.flags.includes('c') || m.flags.includes('e')) t.classList.add('cap'); } });
  return true;
}
// Try the move from -> to. Returns false if it isn't a legal move.
function tryMove(from, to) {
  const fen = boardFen(), cands = new Chess(fen).moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!cands.length) return false;
  if (A.rec) return recMove(cands);
  if (A.puzzle) { puzzleMove(cands); return true; }
  if (A.play) return playMove(cands);
  if (A.drill) { drillMove(cands); return true; }
  if (practicing()) return PR.wait ? prMove(cands) : (clearSel(), true); // ignore moves while the app plays
  if (A.QZ && A.QZ.on && !A.QZ.done) {
    if (!Q.isRepertoireMove(A.QZ.o, cands.map(m => m.san))) { Q.miss(A.QZ); clearSel(); $('#qzm').textContent = '✗ ' + cands[0].san + ' isn’t your repertoire move here — try again, or show the answer.'; return true; }
    qzDone(true);
  }
  const key = posKeys(A.cur)[A.mi];
  for (const m of cands) {
    const c2 = new Chess(fen); c2.move(m); const nk = posKey(c2.fen());
    if (A.mi < A.cur.n && posKeys(A.cur)[A.mi + 1] === nk) { clearSel(); if (A.playing) setPlay(false); A.mi++; show(); return true; }
    for (const src of [A.pool, base()]) for (const l of src) { const K = posKeys(l); for (let i = 0; i < l.n; i++) if (K[i] === key && K[i + 1] === nk) { clearSel(); jumpTo(l, i + 1); return true; } }
  }
  clearSel();
  const m = cands.find(c => c.promotion === 'q') || cands[0];
  A.PEND = { L: A.cur, mi: A.mi, m };
  note('\u201c' + m.san + '\u201d isn\u2019t in your repertoire here. <button id="addmv" class="p" style="padding:3px 12px;min-height:0;font-size:13px">+ Add to repertoire</button> <button id="recfrom" style="padding:3px 12px;min-height:0;font-size:13px">✚ Add a line from here</button>');
  return true;
}
// Pointer events cover mouse, touch and pen. A press that moves more than a few pixels
// becomes a drag; otherwise it behaves like a tap.
const sqAt = (doc, x, y) => { const e = doc.elementFromPoint(x, y); const q = e && e.closest('.sq'); return q && q.closest('#board') ? q : null; };
export function endDrag() {
  if (!A.drag) return;
  if (A.drag.ghost) A.drag.ghost.remove();
  if (A.drag.sq) A.drag.sq.classList.remove('dragging');
  A.drag = null;
}
function onDown(e) {
  if (e.button > 0 || (!A.cur && !A.puzzle && !A.drill && !A.rec) || A.planCard) return;
  if (A.preview && !A.puzzle && !A.play && !A.drill && !A.rec) { show(); return; } // the board was showing a game position: back to the line
  const sq = e.target.closest('.sq'); if (!sq) return;
  const s = sq.dataset.s;
  e.preventDefault();
  if (A.sel && A.sel !== s && tryMove(A.sel, s)) return;            // second tap of tap-tap
  const was = A.sel === s;
  if (!selectSq(s)) { clearSel(); return; }
  A.drag = { from: s, sq, x: e.clientX, y: e.clientY, was, ghost: null, id: e.pointerId };
  try { $('#board').setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ }
}
function onMove(e) {
  if (!A.drag || e.pointerId !== A.drag.id) return;
  if (!A.drag.ghost) {
    if (Math.hypot(e.clientX - A.drag.x, e.clientY - A.drag.y) < 4) return;
    const pc = A.drag.sq.querySelector('svg'); if (!pc) return;
    const doc = A.drag.sq.ownerDocument, w = A.drag.sq.getBoundingClientRect().width;
    A.drag.ghost = pc.cloneNode(true); A.drag.ghost.classList.add('ghost');
    Object.assign(A.drag.ghost.style, { width: w + 'px', height: w + 'px' });
    doc.body.appendChild(A.drag.ghost); A.drag.sq.classList.add('dragging'); A.drag.w = w;
  }
  A.drag.ghost.style.transform = 'translate(' + (e.clientX - A.drag.w / 2) + 'px,' + (e.clientY - A.drag.w / 2) + 'px)';
  const over = sqAt(A.drag.sq.ownerDocument, e.clientX, e.clientY);
  $('#board').querySelectorAll('.over').forEach(x => x !== over && x.classList.remove('over'));
  if (over && over.classList.contains('tgt')) over.classList.add('over');
}
function onUp(e) {
  if (!A.drag || e.pointerId !== A.drag.id) return;
  const d = A.drag, doc = d.sq.ownerDocument; endDrag();
  if (d.ghost) {                                               // drop
    const t = sqAt(doc, e.clientX, e.clientY);
    if (!t || t.dataset.s === d.from || !tryMove(d.from, t.dataset.s)) $('#board').querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  } else if (d.was) clearSel();                               // tapping the selected piece again deselects it
}
const bd = $('#board');
bd.addEventListener('pointerdown', onDown);
bd.addEventListener('pointermove', onMove);
bd.addEventListener('pointerup', onUp);
bd.addEventListener('pointercancel', () => { endDrag(); });
const glance = on => document.body.classList.toggle('glance', on);
$('#glb').onclick = () => { const on = !document.body.classList.contains('glance'); glance(on); try { if (on) document.documentElement.requestFullscreen().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* no fullscreen */ } };
$('#gex').onclick = () => { glance(false); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* no fullscreen */ } };
$('#pop').onclick = async () => {
  if (A.pw) { A.pw.close(); return; }
  const el = $('#player');
  try {
    let w;
    if (window.documentPictureInPicture) w = await documentPictureInPicture.requestWindow({ width: 560, height: 760 });
    else { w = window.open('', 'rp-pop', 'width=560,height=760'); if (!w) throw 0; }
    document.querySelectorAll('style,link[rel=stylesheet]').forEach(s => {
      if (s.tagName === 'LINK') { const l = w.document.createElement('link'); l.rel = 'stylesheet'; l.href = s.href; w.document.head.appendChild(l); }
      else w.document.head.appendChild(s.cloneNode(true));
    });
    const mt = w.document.createElement('meta'); mt.name = 'viewport'; mt.content = 'width=device-width,initial-scale=1'; w.document.head.appendChild(mt);
    w.document.body.className = 'glance';
    w.document.body.appendChild(document.querySelector('svg[aria-hidden]').cloneNode(true));
    const ph = document.createElement('div'); ph.className = 'card'; ph.textContent = 'Playing in the pop-out window. Close it to bring the player back here.';
    el.before(ph); w.document.body.appendChild(el); A.pw = w;
    w.addEventListener('pagehide', () => { const e2 = w.document.querySelector('#player'); A.pw = null; if (e2) ph.before(e2); ph.remove(); });
  } catch (e) { $('#lsub').textContent = 'Pop-out is not available in this browser or page.'; }
};
$('#exmv').onclick = e => { const x = e.target.closest('button'); if (!x || x.dataset.k === undefined) return; const c = A.exKids[+x.dataset.k]; if (c) jumpTo(c.l, c.i + 1); };
$('#chap').onchange = e => { setPool(+e.target.value); if (A.playing) tick(); };
$('#mv').onclick = e => { const i = e.target.dataset && e.target.dataset.i; if (i) { A.mi = +i; show(); if (A.playing) tick(); } };
export const uiSync = []; // functions that put S back into the controls (after settings arrive from another device)
function bind(id, key, fmt) {
  const el = $('#' + id), out = $('#' + id + 'v'); el.value = S[key]; S[key] = +el.value;
  const u = () => { if (out) out.textContent = fmt(S[key]); }; u();
  el.oninput = () => { S[key] = +el.value; u(); save(); };
  uiSync.push(() => { el.value = S[key]; u(); });
}
bind('spd', 'spd', v => (Math.round(v * 100) / 100) + 's'); bind('pau', 'pau', v => (Math.round(v * 10) / 10) + 's');
$('#mode').value = S.mode; uiSync.push(() => { $('#mode').value = S.mode; applyMode(); }); $('#mode').onchange = e => setMode(e.target.value);
/** Change the play mode and start the queue over in it. */
export function setMode(v) { if (v === 'practice' && S.mode !== 'practice') S.back = S.mode; S.mode = v; $('#mode').value = v; save(); applyMode(); if (A.pool.length) { mkOrder(); A.oi = 0; loadLine(); } }
$('#rst').onclick = e => {
  const b = e.target;
  if (b.dataset.arm) { A.resetAt = Date.now(); store('rp-reset-at', A.resetAt); seen.clear(); saveSeen(); seenPos.clear(); savePos(); A.cards = {}; saveCards(); delete b.dataset.arm; b.textContent = 'Reset progress'; clearTimeout(A.rt); if (A.pool.length) { mkOrder(); A.oi = 0; loadLine(); } }
  else { b.dataset.arm = 1; b.textContent = 'Tap again to confirm'; A.rt = setTimeout(() => { delete b.dataset.arm; b.textContent = 'Reset progress'; }, 3000); }
};
for (const k of ['shuf', 'loop', 'stay', 'skip', 'snd', 'say', 'eng']) {
  const el = $('#' + k); el.checked = S[k]; uiSync.push(() => { el.checked = S[k]; });
  el.onchange = () => { S[k] = el.checked; save(); if (k === 'snd' || k === 'say') unlockAudio(); if ((k === 'shuf' || k === 'skip') && A.pool.length) { mkOrder(); A.oi = 0; loadLine(); } if (k === 'stay' && A.playing) { setPlay(false); setPlay(true); } };
}
document.addEventListener('keydown', e => {
  if (!A.cur || A.puzzle || A.planCard || A.play || A.drill || A.rec || $('#player').classList.contains('hide') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); if (!practicing()) setPlay(!A.playing); }
  else if (practicing() && /Arrow(Left|Right)/.test(e.key)) return;
  else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'n' || e.key === 'N') { nextLine(); if (A.playing) tick(); }
  else if (e.key === 'p' || e.key === 'P') { prevLine(); if (A.playing) tick(); }
  else if (e.key === 'f' || e.key === 'F') { A.flip = !A.flip; show(); }
  else if (e.key === 'g' || e.key === 'G') $('#glb').click();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && A.playing && S.stay && !A.wake) { setPlay(false); setPlay(true); } });
