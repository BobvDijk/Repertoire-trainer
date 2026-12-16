// The player: picking lines, drawing the board and moves, playback and its controls.
import { $, S, hideNote, saveCards, savePos, saveSeen, seen, seenPos, spaced } from './dom.js';
import { A } from './state.js';
import { EVAL_MS, evaluate, savedEval } from './eval.js';
import { bookSoon } from './book.js';
import { dueSummary, linePriority, poolEdgeKeys, recordReview, smartOrder, smartStartIndex } from '../smart.js';
import { edgeKeys, isWhitePly, moveLabel, pathText, plyNumber, posKeys, prepare } from '../position.js';
import { endDrag } from './board.js';
import { lichessAnalysisUrl } from '../review.js';
import { prStep, practicing } from './practice.js';
import { saveAt } from './repertoire.js';
import { speak, thump, unlockAudio } from '../effects.js';
import { stopEngine } from '../engine.js';
import { treeSync } from './tree.js';
import { secRefresh } from './sections.js';
import { previewStep } from './mistakes.js';
import { noteHere, noteFollow } from './notes.js';
import { endRecording } from './record.js';

/* ---------- line selection ---------- */
function startIdx(l) { const k = posKeys(l); for (let i = 1; i <= l.n; i++) if (!seenPos.has(k[i])) return i - 1; return -1; }
const done = l => seen.has(l.id) || (S.mode === 'branch' && startIdx(l) < 0);
function skipDone() { if (S.mode === 'branch' && S.skip && !A.anchor) while (A.oi + 1 < A.order.length && startIdx(A.pool[A.order[A.oi]]) < 0) A.oi++; }
export const base = () => A.baseCi < 0 ? A.lines : A.lines.filter(l => l.g === A.baseCi);

export function setAnchor(L, j) {
  const k = posKeys(L)[j], m = new Map(), arr = [];
  for (const l of base()) { const i = posKeys(l).indexOf(k); if (i >= 0) { m.set(l, i); arr.push(l); } }
  A.anchor = { k, L, j, m }; A.pool = arr; A.PE = null; mkOrder();
  const p = A.order.indexOf(A.pool.indexOf(L)); A.oi = p >= 0 ? p : 0; loadLine();
}
// Show line L from ply j. Unlike the ⚓ button this doesn't restrict which lines come next.
export function jumpTo(L, j) {
  if (A.playing) setPlay(false);
  let p = A.pool.indexOf(L);
  if (p < 0) { // not in the current set (another chapter, or outside the ⚓ lines): back to all lines
    A.anchor = null; A.PE = null;
    if (A.baseCi >= 0 && L.g !== A.baseCi) { A.baseCi = -1; $('#chap').value = '-1'; }
    A.pool = base(); mkOrder(); p = A.pool.indexOf(L);
  }
  let o = A.order.indexOf(p);
  if (o < 0) { A.order.splice(A.oi + 1, 0, p); o = A.oi + 1; } // e.g. left out as already seen: play it now
  A.oi = o; loadLine(j);
}
// Explore card: the repertoire's next moves from the position on the board.
function renderEx() {
  if (!A.cur) return;
  const on = !!A.anchor, K = posKeys(A.cur)[A.mi], g = {};
  $('#exoff').classList.toggle('hide', !on);
  let n = 0, ends = 0;
  for (const l of (on ? A.pool : base())) {
    const i = posKeys(l).indexOf(K); if (i < 0) continue;
    n++; if (i >= l.n) { ends++; continue; }
    const s = l.mv[i + 1].san; (g[s] = g[s] || { n: 0, l, i, s }).n++;
  }
  A.exKids = Object.values(g).sort((a, b) => b.n - a.n);
  $('#expath').textContent = (on ? 'Only lines from ' + pathText(A.anchor.L, A.anchor.j) + ' (' + A.pool.length + ') · ' : '')
    + n + (n === 1 ? ' line goes' : ' lines go') + ' through this position' + (ends ? ', ' + ends + ' end here' : '')
    + (on ? '' : '. Drag a piece or tap a move below to follow your repertoire, or play a new move to add it; ⚓ keeps to the lines from here.');
  $('#exmv').innerHTML = A.exKids.map((c, x) => '<button data-k="' + x + '" style="padding:4px 10px">' + c.s + ' <span class="sub">×' + c.n + '</span></button>').join('') || '<span class="sub">No further moves from here.</span>';
}
export function updProg() {
  if (spaced()) { const d = dueSummary(A.PE || (A.PE = poolEdgeKeys(A.pool)), A.cards); $('#prog').textContent = d.due + ' of ' + d.total + ' moves due for review'; return; }
  const n = A.pool.filter(l => seen.has(l.id)).length; $('#prog').textContent = 'Seen ' + n + ' of ' + A.pool.length + ' lines';
}

/* ---------- effects ---------- */
export function fx(m) { if (!m) return; if (S.snd) thump(/x/.test(m.san)); if (S.say) speak(m.san); }
function slide(m) {
  const b = $('#board'), dur = Math.min(260, S.spd * 700), pairs = [[m.from, m.to]];
  if (m.flags.includes('k')) pairs.push(m.color === 'w' ? ['h1', 'f1'] : ['h8', 'f8']);
  else if (m.flags.includes('q')) pairs.push(m.color === 'w' ? ['a1', 'd1'] : ['a8', 'd8']);
  pairs.forEach(([a, z]) => {
    const A = b.querySelector('[data-s="' + a + '"]'), Z = b.querySelector('[data-s="' + z + '"]'), sv = Z && Z.querySelector('svg');
    if (!A || !sv) return;
    const ra = A.getBoundingClientRect(), rz = Z.getBoundingClientRect();
    sv.style.transition = 'none'; sv.style.transform = 'translate(' + (ra.left - rz.left) + 'px,' + (ra.top - rz.top) + 'px)'; sv.classList.add('mv'); sv.getBoundingClientRect();
    sv.style.transition = 'transform ' + dur + 'ms ease-out'; sv.style.transform = 'none'; setTimeout(() => sv.classList.remove('mv'), dur + 20);
  });
}
export function drawArrows(s) {
  let h = ''; const col = { G: '#15781b', R: '#882020', Y: '#e68f00', B: '#003088' };
  const P = q => { let f = 'abcdefgh'.indexOf(q[0]), r = 8 - q[1]; if (A.flip) { f = 7 - f; r = 7 - r; } return [f + .5, r + .5]; };
  for (const t of (s || '').split(',')) {
    const m = t.trim().match(/^([GRYB])([a-h][1-8])([a-h][1-8])?$/); if (!m) continue;
    const c = col[m[1]], [x1, y1] = P(m[2]);
    if (!m[3]) { h += `<circle cx="${x1}" cy="${y1}" r=".46" fill="none" stroke="${c}" stroke-width=".07" opacity=".8"/>`; continue; }
    const [x2, y2] = P(m[3]), dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, ex = x2 - ux * .4, ey = y2 - uy * .4;
    h += `<g opacity=".8" fill="${c}" stroke="${c}"><line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke-width=".15" stroke-linecap="round"/><polygon stroke="none" points="${x2},${y2} ${ex - uy * .22},${ey + ux * .22} ${ex + uy * .22},${ey - ux * .22}"/></g>`;
  }
  $('#ov').innerHTML = h;
}

/* ---------- rendering ---------- */
export function drawBoard(fen, mv, anim) {
  const rows = fen.split(' ')[0].split('/'), grid = [];
  rows.forEach(r => { const a = []; for (const c of r) { if (/\d/.test(c)) for (let i = 0; i < +c; i++) a.push(''); else a.push(c); } grid.push(a); });
  let h = '', chk = '';
  if (mv && /[+#]/.test(mv.san)) { const K = fen.split(' ')[1] === 'w' ? 'K' : 'k'; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if (grid[r][f] === K) chk = 'abcdefgh'[f] + (8 - r); }
  for (let ri = 0; ri < 8; ri++) for (let fi = 0; fi < 8; fi++) {
    const r = A.flip ? 7 - ri : ri, f = A.flip ? 7 - fi : fi, name = 'abcdefgh'[f] + (8 - r), p = grid[r][f];
    const light = (r + f) % 2 === 0, hl = mv && (mv.from === name || mv.to === name);
    const coordF = ri === 7 ? `<i class="f">${'abcdefgh'[f]}</i>` : '', coordR = fi === 7 ? `<i class="r">${8 - r}</i>` : '';
    h += `<div class="sq ${light ? 'l' : 'd'}${hl ? ' hl' : ''}${chk === name ? ' chk' : ''}" data-s="${name}">${coordR}${coordF}${p ? `<svg viewBox="0 0 45 45"><use href="#${p === p.toLowerCase() ? 'b' : 'w'}${p.toUpperCase()}"/></svg>` : ''}</div>`;
  }
  endDrag(); $('#board').innerHTML = h; A.sel = null;
  if (anim && mv) slide(mv);
}
export function drawMoves(upTo = A.cur.n) {
  let h = '', num = A.cur.num;
  for (let i = 1; i <= Math.min(upTo, A.cur.n); i++) {
    if (i === A.cur.tp + 1) h += '<b class="tpm" title="Transposition: continues as in another line">\u21aa</b>';
    if (isWhitePly(A.cur, i)) h += `<b>${num}.</b>`; else { if (i === 1 || i === A.cur.tp + 1) h += `<b>${num}…</b>`; num++; }
    h += `<span data-i="${i}"${i > A.cur.tp ? ' class="tp"' : ''}>${A.cur.mv[i].san}</span>`;
  }
  $('#mv').innerHTML = h || (A.cur.n ? '' : '<span class="sub">No playable moves in this line.</span>');
}
export function show(a) {
  hideNote(); A.preview = false; if (A.puzzle || A.planCard || A.drill) { A.puzzle = A.planCard = A.drill = null; document.body.classList.remove('puzzle'); }
  if (A.play) { A.play = null; document.body.classList.remove('playout'); }
  if (A.rec) endRecording();
  const pr = practicing();
  if (pr) drawMoves(A.mi); // only the moves played so far
  // in practice the PGN's arrows could give the next move away; practice records reviews itself
  drawBoard(A.cur.pos[A.mi], A.cur.mv[A.mi], a); drawArrows(pr ? '' : (A.cur.ar || [])[A.mi]); if (a) fx(A.cur.mv[A.mi]);
  if (a && A.mi > 0 && !pr && !A.peek) { recordReview(A.cards, edgeKeys(A.cur)[A.mi]); clearTimeout(A.et); A.et = setTimeout(saveCards, 500); }
  $('#mv').querySelectorAll('span').forEach(s => s.classList.toggle('on', +s.dataset.i === A.mi));
  const on = $('#mv span.on');
  if (on) { const box = $('#mv'); const t = on.offsetTop - box.offsetTop; if (t < box.scrollTop || t > box.scrollTop + box.clientHeight - 40) box.scrollTop = t - 60; }
  { const n = noteHere(); $('#cm').textContent = (A.mi === A.cur.tp + 1 ? '\u21aa Transposition: continues as in another line. ' : '') + (A.cur.cm[A.mi] || '') + (n ? (A.cur.cm[A.mi] ? ' · ' : '') + '\ud83d\udcdd ' + n.x : ''); }
  $('#lichess').href = lichessAnalysisUrl(A.cur.pos[A.mi], A.cur.side); // the position on the board
  $('#rmmv').disabled = A.mi < 1; if (A.rmArm) { A.rmArm = null; $('#rmmv').textContent = '\ud83d\uddd1 Remove move'; }
  $('#big').textContent = A.mi > 0 ? plyNumber(A.cur, A.mi) + (isWhitePly(A.cur, A.mi) ? '. ' : '… ') + A.cur.mv[A.mi].san : 'Start';
  if (A.mi === A.cur.n && A.cur.n > 0 && !seen.has(A.cur.id)) { seen.add(A.cur.id); saveSeen(); }
  { const k = posKeys(A.cur)[A.mi]; if (!seenPos.has(k)) { seenPos.add(k); savePos(); } }
  updProg(); renderEx(); saveAt(); secRefresh(); if (A.TT) treeSync(); if (A.TAB === 'book') bookSoon(); if (A.TAB === 'mid') noteFollow();
  if (S.eng && !pr && A.cur.n > 0 && A.mi === A.cur.n) evaluate(); else stopEngine();
}
export function loadLine(startAt) {
  A.cur = A.pool[A.order[A.oi]]; prepare(A.cur);
  A.mi = startAt !== undefined ? startAt : A.anchor ? A.anchor.m.get(A.cur) : S.mode === 'branch' ? Math.max(0, startIdx(A.cur)) : spaced() ? smartStartIndex(A.cur, A.cards) : 0;
  if (A.cur.g !== A.lastG) { A.lastG = A.cur.g; if (A.cur.or) A.flip = A.cur.or === 'black'; }
  if (practicing()) A.flip = A.cur.side === 'b'; // practice from your own side
  $('#lname').textContent = A.cur.name;
  $('#lsub').textContent = `Line ${A.cur.k} of ${A.cur.of} · ${A.oi + 1}/${A.order.length} in queue${seen.has(A.cur.id) ? ' · ✓ seen' : ''}${A.mi > 0 ? ' · from move ' + (A.cur.num + Math.floor((A.mi + (A.cur.black ? 1 : 0)) / 2)) : ''}` + (A.cur.bad ? ' · line stops at ' + moveLabel(A.cur, A.cur.badAt.ply, A.cur.badAt.san) + ' (not a legal move here)' : '');
  drawMoves(); show(); prStep();
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
export function mkOrder() {
  A.order = A.pool.map((_, i) => i);
  if (A.anchor) { if (S.shuf) shuffle(A.order); return; }
  if (spaced()) { A.order = smartOrder(A.pool, A.cards); return; }
  if (S.skip) {
    const u = A.order.filter(i => !done(A.pool[i]));
    if (u.length) A.order = u;
    else { A.pool.forEach(l => { seen.delete(l.id); posKeys(l).forEach(k => seenPos.delete(k)); }); saveSeen(); savePos(); }
  }
  if (S.shuf) shuffle(A.order);
}
export function setPool(ci) { A.baseCi = ci; A.anchor = null; A.PE = null; A.pool = base(); A.oi = 0; A.lastG = -1; mkOrder(); loadLine(); }
export function nextLine(auto) {
  if (spaced() && !A.anchor) { mkOrder(); if (auto && !S.loop && linePriority(A.pool[A.order[0]], A.cards) < 1) return false; A.oi = 0; }
  else if (A.oi + 1 >= A.order.length) { if (auto && !S.loop) return false; mkOrder(); A.oi = 0; }
  else A.oi++;
  skipDone(); loadLine(); return true;
}
export function prevLine() { A.oi = A.oi > 0 ? A.oi - 1 : A.order.length - 1; loadLine(); }

/* ---------- playback ---------- */
export function tick() {
  clearTimeout(A.timer); if (!A.playing) return;
  const end = A.mi >= A.cur.n;
  A.timer = setTimeout(() => {
    if (end) { if (!nextLine(true)) { setPlay(false); return; } } else { A.mi++; show(true); }
    tick();
    // the last move stays up as long as any other move; the pause between lines comes on top
  }, end ? (S.spd + S.pau) * 1000 + (S.eng && !savedEval(A.cur, A.mi) ? EVAL_MS : 0) : (A.mi === 0 ? 900 : S.spd * 1000));
}
export async function setPlay(v) {
  A.playing = v; if (v) unlockAudio(); $('#pp').innerHTML = v ? PAUSE : PLAY;
  if (v) tick(); else clearTimeout(A.timer);
  try {
    if (v && S.stay && navigator.wakeLock && !A.wake) { A.wake = await navigator.wakeLock.request('screen'); A.wake.addEventListener('release', () => A.wake = null); }
    if (!v && A.wake) { A.wake.release(); A.wake = null; }
  } catch (e) { /* wake lock refused */ }
}
export function step(d) {
  if (A.puzzle || A.planCard || A.play || A.drill || A.rec) return; // a puzzle or a plan on the board (Train), or playing a position out
  if (A.preview && previewStep(d)) return; // a game is on the board (Games)
  const w = A.playing, o = A.mi; A.mi = Math.max(0, Math.min(A.cur.n, A.mi + d)); show(A.mi === o + 1); if (w) tick(); }

/* ---------- controls ---------- */
$('#pp').onclick = () => { if (!A.playing && A.mi >= A.cur.n && A.cur.n === 0) return; setPlay(!A.playing); };
$('#sf').onclick = () => step(1); $('#sb').onclick = () => step(-1);
$('#nl').onclick = () => { nextLine(); if (A.playing) tick(); }; $('#pl').onclick = () => { prevLine(); if (A.playing) tick(); };
$('#fl').onclick = () => { A.flip = !A.flip; show(); };
$('#exgo').onclick = () => setAnchor(A.cur, A.mi);
$('#exroot').onclick = () => { if (A.cur) { A.mi = 0; show(); } };
$('#exoff').onclick = () => setPool(A.baseCi);

/* ---------- icons ---------- */
const ic = p => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
const PLAY = ic('<path d="M8 5.5v13l11-6.5z"/>') + '<span>Play</span>';
const PAUSE = ic('<rect x="6.5" y="5.5" width="3.8" height="13" rx="1"/><rect x="13.7" y="5.5" width="3.8" height="13" rx="1"/>') + '<span>Pause</span>';
$('#pp').innerHTML = PLAY;
$('#pl').innerHTML = ic('<rect x="5" y="5.5" width="2.4" height="13" rx="1"/><path d="M19 5.5v13L9.5 12z"/>');
$('#sb').innerHTML = ic('<path d="M16 5.5v13L7 12z"/>');
$('#sf').innerHTML = ic('<path d="M8 5.5v13L17 12z"/>');
$('#nl').innerHTML = ic('<path d="M5 5.5v13L14.5 12z"/><rect x="16.6" y="5.5" width="2.4" height="13" rx="1"/>');
$('#back').onclick = () => { $('#empty').classList.add('hide'); $('#player').classList.remove('hide'); ['#load2', '#glb', '#pop'].forEach(x => $(x).classList.remove('hide')); };
