// Loading repertoires, exporting the live PGN, removing and adding moves, where you left off.
import { $, S, load, note, save, store } from './dom.js';
import { A } from './state.js';
import { Chess } from '../../vendor/chess.mjs';
import { addLines, buildLines, renumber, writePgn } from '../pgn.js';
import { base, jumpTo, loadLine, mkOrder, setPlay, setPool } from './player.js';
import { buildRepIndex, edgeKeys, followTranspositions, isWhitePly, lineThrough, moveLabel, plyNumber, posKey, posKeys, prepare, removeMoves } from '../position.js';
import { evaluate } from './eval.js';
import { rvRender } from './games.js';

/* ---------- loading ---------- */
export const TX = { w: '', b: '' };
try {
  TX.w = localStorage.getItem('rp-pgn-w') || ''; TX.b = localStorage.getItem('rp-pgn-b') || '';
  // the first version stored one PGN under 'rp-pgn': move it to the White slot once
  const old = localStorage.getItem('rp-pgn');
  if (old) { if (!TX.w && !TX.b) { TX.w = old; localStorage.setItem('rp-pgn-w', old); } localStorage.removeItem('rp-pgn'); }
} catch (e) { /* no storage */ }
export const repFor = c => A.REPC[c] || (A.REPC[c] = buildRepIndex(A.lines, c));
// Per-side import options; the stored PGN is re-parsed with them on every load.
export const OPT = { w: { mainOnly: false }, b: { mainOnly: false }, ...load('rp-pgnopt', {}) };
const SKIP = { w: 0, b: 0 };
// Moves removed from the repertoire, per side: [{k: edge key, label: '3.Bc4'}]. The stored PGN is
// not changed; removals are applied on every load, so they can be undone.
export const RM = { w: [], b: [], ...load('rp-removed', {}) };
const saveRM = () => { store('rp-removed', RM); A.syncDirty('state'); };
// Moves added in the app, per side: [{cn: chapter name, sans: moves from the chapter's start}].
// Like removals they are kept next to the PGN and applied on load; the export includes them.
export const ADD = { w: [], b: [], ...load('rp-added', {}) };
const saveADD = () => { store('rp-added', ADD); A.syncDirty('state'); };
export function buildAll() {
  A.lines = []; A.chapters = []; A.REPC = {}; A.TSIG = '';
  const counts = [0, 0];
  ['w', 'b'].forEach((sd, x) => {
    SKIP[sd] = 0;
    if (!TX[sd]) return;
    const r = buildLines(TX[sd], sd, A.chapters.length, OPT[sd]);
    if (ADD[sd].length) addLines(r, ADD[sd], sd, A.chapters.length);
    if (RM[sd].length) r.lines = removeMoves(r.lines, new Set(RM[sd].map(x => x.k))).lines;
    followTranspositions(r.lines); // lines that stop where another move order goes on, go on too
    A.chapters.push(...r.chapters); A.lines.push(...r.lines); counts[x] = r.lines.length; SKIP[sd] = r.skipped;
  });
  renumber(A.lines, A.chapters);
  return counts;
}
export function impStatus() {
  const one = sd => { const n = A.lines.filter(l => l.side === sd).length; return n ? n + (n === 1 ? ' line' : ' lines') + (SKIP[sd] ? ' (' + SKIP[sd] + ' alternative move' + (SKIP[sd] > 1 ? 's' : '') + ' skipped)' : '') : 'not loaded'; };
  // lines that stop early because a move in the PGN can't be played
  const bad = A.lines.filter(l => prepare(l).bad);
  $('#impst').textContent = 'White: ' + one('w') + ' \u00b7 Black: ' + one('b') + (bad.length
    ? '. ' + bad.length + (bad.length > 1 ? ' lines stop' : ' line stops') + ' early at a move that isn\u2019t legal there, e.g. ' + moveLabel(bad[0], bad[0].badAt.ply, bad[0].badAt.san) + ' in \u201c' + bad[0].name.replace(/^. /, '') + '\u201d.'
    : '');
  const n = RM[$('#side').value].length;
  const na = ADD[$('#side').value].length;
  $('#rmrestore').classList.toggle('hide', !n); $('#rmrestore').textContent = 'Restore ' + n + ' removed move' + (n > 1 ? 's' : '');
  const sd = $('#side').value, ls = A.lines.filter(l => l.side === sd);
  $('#pgnrow').classList.toggle('hide', !ls.length);
  if (A.delArm !== sd) { A.delArm = null; $('#repdel').textContent = '\ud83d\uddd1 Remove repertoire'; }
  $('#pgnst').textContent = ls.length ? 'Your ' + (sd === 'b' ? 'Black' : 'White') + ' repertoire as it is now (' + ls.length + (ls.length === 1 ? ' line' : ' lines') + (na ? ', with ' + na + (na === 1 ? ' addition' : ' additions') + ' made in the app' : '') + (n || SKIP[sd] ? ', without removed or skipped moves' : '') + ')' : '';
}
/* ---------- export the live repertoire as PGN ---------- */
const exportName = sd => 'repertoire-' + (sd === 'b' ? 'black' : 'white') + '-' + new Date().toISOString().slice(0, 10) + '.pgn';
$('#pgnexp').onclick = async () => {
  const sd = $('#side').value, text = writePgn(A.lines, A.chapters, sd), name = exportName(sd), type = 'application/x-chess-pgn';
  // On phones the share sheet works best (save to Files, send, open in another app)
  const file = typeof File === 'function' ? new File([text], name, { type }) : null;
  if (file && navigator.canShare && matchMedia('(pointer:coarse)').matches && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); $('#pgnst').textContent = 'Shared ' + name; return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  $('#pgnst').textContent = 'Saved ' + name;
};
$('#pgncopy').onclick = async () => {
  try { await navigator.clipboard.writeText(writePgn(A.lines, A.chapters, $('#side').value)); $('#pgnst').textContent = 'PGN copied to the clipboard'; }
  catch (e) { $('#pgnst').textContent = 'This browser didn\u2019t allow copying; use Export PGN instead.'; }
};
export function refreshPlayer(resume) {
  fillChapters();
  setPlay(false); if (!(resume && resumeAt())) setPool(-1); rvRender();
}
// Where you were (this device): the chapter, and in view modes the line and move, to pick up from next time.
// Synced with progress, so another device opens where you left off, as long as you haven't started there yet.
document.addEventListener('pointerdown', () => { A.touched = true; }, true);
document.addEventListener('keydown', () => { A.touched = true; }, true);
document.addEventListener('change', () => { A.touched = true; }, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') A.touched = false; });
export function saveAt() {
  if (!A.cur || (A.QZ && A.QZ.on) || !A.touched) return; // only where you went yourself (not where the app put you)
  const a = { c: A.baseCi >= 0 ? A.chapters[A.baseCi].name : null, id: A.cur.id, mi: A.mi };
  clearTimeout(A.atT); A.atT = setTimeout(() => {
    const o = load('rp-at', null);
    if (o && o.c === a.c && o.id === a.id && o.mi === a.mi) return;
    store('rp-at', { ...a, t: Date.now() }); A.syncDirty('progress');
  }, 300);
}
export function resumeAt() {
  const a = load('rp-at', null); if (!a) return false;
  const ci = a.c ? A.chapters.findIndex(c => c.name === a.c && c.count) : -1;
  if (a.c && ci < 0) return false; // that chapter is gone
  A.baseCi = ci; $('#chap').value = String(ci); A.anchor = null; A.PE = null; A.pool = base(); A.oi = 0; A.lastG = -1; mkOrder();
  const L = S.mode !== 'practice' && A.pool.find(l => l.id === a.id); // practice starts at what's due
  if (L) jumpTo(L, Math.min(a.mi, L.n)); else loadLine();
  return true;
}
function fillChapters() {
  $('#chap').innerHTML = `<option value="-1">All chapters (${A.lines.length} ${A.lines.length === 1 ? 'line' : 'lines'})</option>` + A.chapters.map((c, i) => c.count ? `<option value="${i}">${c.name.replace(/</g, '&lt;')} (${c.count})</option>` : '').join('');
  $('#chap').value = String(A.baseCi);
}
// After removing or restoring moves: rebuild, then go back to position `key` (if it still exists).
export function rebuildAt(key, msg) {
  buildAll(); impStatus(); fillChapters(); rvRender();
  if (A.baseCi >= 0 && !A.chapters[A.baseCi].count) { A.baseCi = -1; $('#chap').value = '-1'; }
  if (A.playing) setPlay(false);
  if (!A.lines.length) { $('#load2').click(); return; }
  const l = lineThrough(base(), key) || lineThrough(A.lines, key);
  if (l) jumpTo(l, posKeys(l).indexOf(key)); else setPool(A.baseCi);
  if (msg) $('#expath').innerHTML = msg;
}
// Remove the move on the board (and everything after it) from the repertoire. Two taps to confirm.
$('#rmmv').onclick = () => {
  if (!A.cur || A.mi < 1) return;
  const k = edgeKeys(A.cur)[A.mi], sd = A.cur.side, b = $('#rmmv');
  const label = plyNumber(A.cur, A.mi) + (isWhitePly(A.cur, A.mi) ? '.' : '\u2026') + A.cur.mv[A.mi].san;
  if (A.rmArm !== k) {
    const n = linesWith(sd, k);
    A.rmArm = k; b.textContent = 'Remove ' + label + ' (' + n + ' line' + (n > 1 ? 's' : '') + ')? Tap again';
    clearTimeout(b.t); b.t = setTimeout(() => { A.rmArm = null; b.textContent = '\ud83d\uddd1 Remove move'; }, 4000);
    return;
  }
  A.rmArm = null; clearTimeout(b.t); b.textContent = '\ud83d\uddd1 Remove move';
  $('#expath').innerHTML = removeEdge(sd, k, label, posKeys(A.cur)[A.mi - 1]) + ' <button id="rmundo" style="padding:3px 12px;min-height:0;font-size:13px">Undo</button>';
};
/** How many of your lines on side `sd` have the move with edge key `k`. */
export const linesWith = (sd, k) => A.lines.filter(l => l.side === sd && edgeKeys(l).includes(k)).length;
/** Remove a move (edge key k, and everything after it) from your `sd` repertoire; the board goes to position `back`. */
export function removeEdge(sd, k, label, back) {
  RM[sd].push({ k, label }); saveRM();
  rebuildAt(back);
  return 'Removed ' + label + ' from your ' + (sd === 'b' ? 'Black' : 'White') + ' repertoire.';
}
/** Undo removeEdge: the move comes back; the board goes to position `back`. */
export function unremoveEdge(sd, k, back) {
  const i = RM[sd].findIndex(x => x.k === k); if (i < 0) return null;
  const [x] = RM[sd].splice(i, 1); saveRM();
  rebuildAt(back);
  return x.label;
}

// Add the move just played on the board (PEND) to the line on the board, in its chapter.
function addMove() {
  if (!A.PEND || A.PEND.L !== A.cur || A.PEND.mi !== A.mi) return;
  const { m } = A.PEND; A.PEND = null;
  addToRepertoire(A.cur, A.mi, [m.san], true);
}
// Add moves (SAN) played at ply `at` of line L, in L's chapter; go: then show the first one.
export function addToRepertoire(L, at, sans, go) {
  addPaths(L, at, sans.map(san => [...L.sans.slice(0, at), san]));
  let key = posKeys(L)[at];
  if (go) { const c2 = new Chess(L.pos[at]); c2.move(sans[0]); key = posKey(c2.fen()); }
  const what = sans.length === 1 ? moveLabel(L, at + 1, sans[0]) : sans.length + ' replies';
  rebuildAt(key);
  addedNote(L.side, what);
}
export const addedNote = (sd, what) => note('Added ' + what + ' to your ' + (sd === 'b' ? 'Black' : 'White') + ' repertoire. <button id="addundo" style="padding:3px 12px;min-height:0;font-size:13px">Undo</button>');
// Add whole move paths (SAN, from the start of L's chapter) to L's chapter, as one undoable step.
export function addPaths(L, at, paths) {
  const sd = L.side;
  A.LASTADD = { sd, add: ADD[sd].slice(), rm: RM[sd].slice(), key: posKeys(L)[at] };
  for (const path of paths) {
    const c = new Chess(L.pos[0]);
    path.slice(0, -1).forEach(s => c.move(s));
    const k = posKey(c.fen()) + c.move(path[path.length - 1]).san;
    RM[sd] = RM[sd].filter(x => x.k !== k); // removed before: not any more
    // an addition this one extends isn't needed any more
    ADD[sd] = ADD[sd].filter(a => !(a.cn === L.cn && a.sans.length < path.length && a.sans.every((x, i) => x === path[i])));
    ADD[sd].push({ cn: L.cn, sans: path });
  }
  saveRM(); saveADD();
}

$('#note').onclick = e => {
  if (e.target.closest('#appreload')) location.reload();
  else if (e.target.closest('#addmv')) addMove();
  else if (e.target.closest('#addundo')) undoAdd();
  else if (e.target.closest('#evre')) evaluate(true);
  else if (e.target.closest('#evauto')) { S.eng = true; $('#eng').checked = true; save(); evaluate(false); }
};
export function undoAdd() {
  if (!A.LASTADD) return;
  const { sd, add, rm, key } = A.LASTADD; A.LASTADD = null;
  ADD[sd] = add; RM[sd] = rm; saveADD(); saveRM();
  rebuildAt(key);
  note('The added move is gone again.');
}
$('#expath').onclick = e => {
  if (!e.target.closest('#rmundo')) return;
  const sd = A.cur ? A.cur.side : 'w', last = RM[sd].pop(); if (!last) return; saveRM();
  rebuildAt(posKeys(A.cur)[A.mi], 'Restored ' + last.label + '.');
};
// Remove the selected side's repertoire from the app (two taps). Progress is kept, so
// importing the same repertoire again brings it back.
$('#repdel').onclick = () => {
  const sd = $('#side').value, nm = sd === 'b' ? 'Black' : 'White', b = $('#repdel');
  if (A.delArm !== sd) {
    A.delArm = sd; b.textContent = 'Remove your ' + nm + ' repertoire? Tap again';
    clearTimeout(b.t); b.t = setTimeout(() => { A.delArm = null; b.textContent = '\ud83d\uddd1 Remove repertoire'; }, 4000);
    return;
  }
  clearTimeout(b.t); A.delArm = null;
  TX[sd] = ''; RM[sd] = []; saveRM();
  try { localStorage.removeItem('rp-pgn-' + sd); } catch (e) { /* no storage */ }
  A.syncDirty('pgn-' + sd);
  setPlay(false); buildAll(); impStatus(); rvRender();
  if (A.lines.length) refreshPlayer(); else { A.cur = null; $('#back').classList.add('hide'); }
  $('#impst').textContent = nm + ' repertoire removed. ' + $('#impst').textContent;
};
$('#rmrestore').onclick = () => { const sd = $('#side').value; RM[sd] = []; saveRM(); buildAll(); impStatus(); if (A.lines.length) refreshPlayer(); };
export function start(text, side, resume) {
  if (text !== undefined) {
    const prev = TX[side]; TX[side] = text; const r = buildAll();
    if (!r[side === 'w' ? 0 : 1]) { TX[side] = prev; buildAll(); impStatus(); $('#impst').textContent = 'No readable lines in that PGN. ' + $('#impst').textContent; return false; }
    try { localStorage.setItem('rp-pgn-' + side, text); } catch (e) { /* full */ }
    A.syncDirty('pgn-' + side);
  } else buildAll();
  impStatus(); if (!A.lines.length) return false;
  $('#empty').classList.add('hide'); $('#player').classList.remove('hide'); ['#load2', '#glb', '#pop'].forEach(x => $(x).classList.remove('hide'));
  refreshPlayer(resume); return true;
}
// "Skip alternative moves for my side": a per-side setting, applied right away to a loaded repertoire.
const syncMainOnly = () => { $('#mainonly').checked = !!OPT[$('#side').value].mainOnly; impStatus(); };
$('#side').onchange = syncMainOnly;
$('#mainonly').onchange = e => {
  const sd = $('#side').value; OPT[sd] = { ...OPT[sd], mainOnly: e.target.checked }; store('rp-pgnopt', OPT); A.syncDirty('state');
  if (!TX[sd]) return;
  buildAll(); impStatus(); if (A.lines.length) refreshPlayer();
};
syncMainOnly();
const readFile = f => { const r = new FileReader(); r.onload = () => start(String(r.result), $('#side').value); r.readAsText(f); };
$('#pick').onclick = () => $('#file').click();
$('#file').onchange = e => e.target.files[0] && readFile(e.target.files[0]);
const dz = $('#drop');
['dragover', 'dragenter'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
document.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) readFile(f); });
$('#go').onclick = () => { const t = $('#paste').value.trim(); if (t) start(t, $('#side').value); };
$('#sample').onclick = () => {
  start(`[Event "Italian Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 {The Italian. Aim for a quick d4 and a strong centre. [%cal Gc2c3,Gd2d4] [%csl Gd4]} Bc5 (3... Nf6 4. d3 {A calm setup (Giuoco Pianissimo).} Bc5 5. c3 d6) 4. c3 {Prepares d4.} Nf6 5. d3 d6 6. O-O O-O *`, 'w');
  start(`[Event "Caro-Kann"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 {The main idea: develop the bishop before ...e6.} 5. Ng3 Bg6 6. h4 h6 (6... h5 7. Nh3) 7. Nf3 Nd7 *`, 'b');
};
$('#load2').onclick = () => { setPlay(false); $('#player').classList.add('hide'); $('#empty').classList.remove('hide'); $('#load2').classList.add('hide'); $('#glb').classList.add('hide'); $('#pop').classList.add('hide'); document.body.classList.remove('glance'); $('#back').classList.toggle('hide', !A.lines.length); impStatus(); };
