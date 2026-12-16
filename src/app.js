// UI: wires the pure modules to the page. Ported from the original single-file version.
import { Chess } from '../vendor/chess.mjs';
import { buildLines, renumber, writePgn, addLines } from './pgn.js';
import { posKey, prepare, posKeys, edgeKeys, pathText, isWhitePly, plyNumber,
  buildRepIndex, lineThrough, buildGraph, spanTree, removeMoves, moveLabel, followTranspositions, stripCheck } from './position.js';
import { linePriority, smartStartIndex, recordReview, recordMistake, recordGameMistake, smartOrder, poolEdgeKeys, dueSummary } from './smart.js';
import { progressStats, weakMoves, repertoireMoveKeys } from './stats.js';
import { lichessGamesUrl, lichessAnalysisUrl, parseLichessGames, mergeGames, summarize, shouldAutoCheck, migrateReview, addAccount,
  removeAccount, gameKey, toReview, capReviewed, fetchMax, FIRST_FETCH } from './review.js';
import * as Q from './quiz.js';
import { unlockAudio, thump, speak } from './effects.js';
import { createSync } from './sync.js';
import { analyse, stopEngine, forSide, scoreText, pvSan, gameOverText } from './engine.js';
import { buildCoverage, sanPath, THRESHOLDS } from './build.js';
import { explorerUrl, parseExplorer, commonReplies, ratingFromUser, bucketFor, shortCount, RATING_BUCKETS, MIN_SHARE } from './book.js';
import { firebaseConfig } from './firebase-config.js';

let pw = null;
const $ = s => document.querySelector(s) || (pw && pw.document.querySelector(s));
let lines = [], chapters = [], pool = [], order = [], oi = 0, mi = 0, cur = null, playing = false, timer = null, flip = false, lastG = -1, wake = null;

/* ---------- storage ---------- */
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } };
// Tells the sync engine (when signed in) that a synced document changed on this device.
let syncDirty = () => {};
const S = { spd: 0.8, pau: 1, shuf: false, loop: true, stay: false, skip: true, mode: 'full', snd: false, say: false, eng: false, ...load('rp-set', {}) };
const save = () => { store('rp-set', S); syncDirty('state'); };
// Smart review and Practice both pick lines by what's due
const spaced = () => S.mode === 'smart' || S.mode === 'practice';
let peek = null; // practice paused to look around: {L, mi} to go back to
const seen = new Set(load('rp-seen', []));
const saveSeen = () => { store('rp-seen', [...seen]); syncDirty('progress'); };
const seenPos = new Set(load('rp-pos', []));
const savePos = () => { store('rp-pos', [...seenPos]); syncDirty('progress'); };
let edges = load('rp-edges', {}), resetAt = load('rp-reset-at', 0);
const saveEdges = () => { store('rp-edges', edges); syncDirty('progress'); };
addEventListener('pagehide', saveEdges);

/* ---------- line selection ---------- */
function startIdx(l) { const k = posKeys(l); for (let i = 1; i <= l.n; i++) if (!seenPos.has(k[i])) return i - 1; return -1; }
const done = l => seen.has(l.id) || (S.mode === 'branch' && startIdx(l) < 0);
function skipDone() { if (S.mode === 'branch' && S.skip && !anchor) while (oi + 1 < order.length && startIdx(pool[order[oi]]) < 0) oi++; }
let PE = null, anchor = null, baseCi = -1, exKids = [], sel = null;
const base = () => baseCi < 0 ? lines : lines.filter(l => l.g === baseCi);

function setAnchor(L, j) {
  const k = posKeys(L)[j], m = new Map(), arr = [];
  for (const l of base()) { const i = posKeys(l).indexOf(k); if (i >= 0) { m.set(l, i); arr.push(l); } }
  anchor = { k, L, j, m }; pool = arr; PE = null; mkOrder();
  const p = order.indexOf(pool.indexOf(L)); oi = p >= 0 ? p : 0; loadLine();
}
// Show line L from ply j. Unlike the ⚓ button this doesn't restrict which lines come next.
function jumpTo(L, j) {
  if (playing) setPlay(false);
  let p = pool.indexOf(L);
  if (p < 0) { // not in the current set (another chapter, or outside the ⚓ lines): back to all lines
    anchor = null; PE = null;
    if (baseCi >= 0 && L.g !== baseCi) { baseCi = -1; $('#chap').value = '-1'; }
    pool = base(); mkOrder(); p = pool.indexOf(L);
  }
  let o = order.indexOf(p);
  if (o < 0) { order.splice(oi + 1, 0, p); o = oi + 1; } // e.g. left out as already seen: play it now
  oi = o; loadLine(j);
}
// Explore card: the repertoire's next moves from the position on the board.
function renderEx() {
  if (!cur) return;
  const on = !!anchor, K = posKeys(cur)[mi], g = {};
  $('#exoff').classList.toggle('hide', !on);
  let n = 0, ends = 0;
  for (const l of (on ? pool : base())) {
    const i = posKeys(l).indexOf(K); if (i < 0) continue;
    n++; if (i >= l.n) { ends++; continue; }
    const s = l.mv[i + 1].san; (g[s] = g[s] || { n: 0, l, i, s }).n++;
  }
  exKids = Object.values(g).sort((a, b) => b.n - a.n);
  $('#expath').textContent = (on ? 'Only lines from ' + pathText(anchor.L, anchor.j) + ' (' + pool.length + ') · ' : '')
    + n + (n === 1 ? ' line goes' : ' lines go') + ' through this position' + (ends ? ', ' + ends + ' end here' : '')
    + (on ? '' : '. Drag a piece or tap a move below to follow your repertoire, or play a new move to add it; ⚓ keeps to the lines from here.');
  $('#exmv').innerHTML = exKids.map((c, x) => '<button data-k="' + x + '" style="padding:4px 10px">' + c.s + ' <span class="sub">×' + c.n + '</span></button>').join('') || '<span class="sub">No further moves from here.</span>';
}
function updProg() {
  if (spaced()) { const d = dueSummary(PE || (PE = poolEdgeKeys(pool)), edges); $('#prog').textContent = d.due + ' of ' + d.total + ' moves due for review'; return; }
  const n = pool.filter(l => seen.has(l.id)).length; $('#prog').textContent = 'Seen ' + n + ' of ' + pool.length + ' lines';
}

/* ---------- effects ---------- */
function fx(m) { if (!m) return; if (S.snd) thump(/x/.test(m.san)); if (S.say) speak(m.san); }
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
function drawArrows(s) {
  let h = ''; const col = { G: '#15781b', R: '#882020', Y: '#e68f00', B: '#003088' };
  const P = q => { let f = 'abcdefgh'.indexOf(q[0]), r = 8 - q[1]; if (flip) { f = 7 - f; r = 7 - r; } return [f + .5, r + .5]; };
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
function drawBoard(fen, mv, anim) {
  const rows = fen.split(' ')[0].split('/'), grid = [];
  rows.forEach(r => { const a = []; for (const c of r) { if (/\d/.test(c)) for (let i = 0; i < +c; i++) a.push(''); else a.push(c); } grid.push(a); });
  let h = '', chk = '';
  if (mv && /[+#]/.test(mv.san)) { const K = fen.split(' ')[1] === 'w' ? 'K' : 'k'; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if (grid[r][f] === K) chk = 'abcdefgh'[f] + (8 - r); }
  for (let ri = 0; ri < 8; ri++) for (let fi = 0; fi < 8; fi++) {
    const r = flip ? 7 - ri : ri, f = flip ? 7 - fi : fi, name = 'abcdefgh'[f] + (8 - r), p = grid[r][f];
    const light = (r + f) % 2 === 0, hl = mv && (mv.from === name || mv.to === name);
    const coordF = ri === 7 ? `<i class="f">${'abcdefgh'[f]}</i>` : '', coordR = fi === 7 ? `<i class="r">${8 - r}</i>` : '';
    h += `<div class="sq ${light ? 'l' : 'd'}${hl ? ' hl' : ''}${chk === name ? ' chk' : ''}" data-s="${name}">${coordR}${coordF}${p ? `<svg viewBox="0 0 45 45"><use href="#${p === p.toLowerCase() ? 'b' : 'w'}${p.toUpperCase()}"/></svg>` : ''}</div>`;
  }
  endDrag(); $('#board').innerHTML = h; sel = null;
  if (anim && mv) slide(mv);
}
function drawMoves(upTo = cur.n) {
  let h = '', num = cur.num;
  for (let i = 1; i <= Math.min(upTo, cur.n); i++) {
    if (i === cur.tp + 1) h += '<b class="tpm" title="Transposition: continues as in another line">\u21aa</b>';
    if (isWhitePly(cur, i)) h += `<b>${num}.</b>`; else { if (i === 1 || i === cur.tp + 1) h += `<b>${num}…</b>`; num++; }
    h += `<span data-i="${i}"${i > cur.tp ? ' class="tp"' : ''}>${cur.mv[i].san}</span>`;
  }
  $('#mv').innerHTML = h || (cur.n ? '' : '<span class="sub">No playable moves in this line.</span>');
}
let et = null;
function show(a) {
  hideNote();
  const pr = practicing();
  if (pr) drawMoves(mi); // only the moves played so far
  // in practice the PGN's arrows could give the next move away; practice records reviews itself
  drawBoard(cur.pos[mi], cur.mv[mi], a); drawArrows(pr ? '' : (cur.ar || [])[mi]); if (a) fx(cur.mv[mi]);
  if (a && mi > 0 && !pr && !peek) { recordReview(edges, edgeKeys(cur)[mi]); clearTimeout(et); et = setTimeout(saveEdges, 500); }
  $('#mv').querySelectorAll('span').forEach(s => s.classList.toggle('on', +s.dataset.i === mi));
  const on = $('#mv span.on');
  if (on) { const box = $('#mv'); const t = on.offsetTop - box.offsetTop; if (t < box.scrollTop || t > box.scrollTop + box.clientHeight - 40) box.scrollTop = t - 60; }
  $('#cm').textContent = (mi === cur.tp + 1 ? '\u21aa Transposition: continues as in another line. ' : '') + (cur.cm[mi] || '');
  $('#lichess').href = lichessAnalysisUrl(cur.pos[mi], cur.side); // the position on the board
  $('#rmmv').disabled = mi < 1; if (rmArm) { rmArm = null; $('#rmmv').textContent = '\ud83d\uddd1 Remove move'; }
  $('#big').textContent = mi > 0 ? plyNumber(cur, mi) + (isWhitePly(cur, mi) ? '. ' : '… ') + cur.mv[mi].san : 'Start';
  if (mi === cur.n && cur.n > 0 && !seen.has(cur.id)) { seen.add(cur.id); saveSeen(); }
  { const k = posKeys(cur)[mi]; if (!seenPos.has(k)) { seenPos.add(k); savePos(); } }
  updProg(); renderEx(); saveAt(); if (TT) treeSync(); if (TAB === 'book') bookSoon();
  if (S.eng && !pr && cur.n > 0 && mi === cur.n) evaluate(); else stopEngine();
}
function loadLine(startAt) {
  cur = pool[order[oi]]; prepare(cur);
  mi = startAt !== undefined ? startAt : anchor ? anchor.m.get(cur) : S.mode === 'branch' ? Math.max(0, startIdx(cur)) : spaced() ? smartStartIndex(cur, edges) : 0;
  if (cur.g !== lastG) { lastG = cur.g; if (cur.or) flip = cur.or === 'black'; }
  if (practicing()) flip = cur.side === 'b'; // practice from your own side
  $('#lname').textContent = cur.name;
  $('#lsub').textContent = `Line ${cur.k} of ${cur.of} · ${oi + 1}/${order.length} in queue${seen.has(cur.id) ? ' · ✓ seen' : ''}${mi > 0 ? ' · from move ' + (cur.num + Math.floor((mi + (cur.black ? 1 : 0)) / 2)) : ''}` + (cur.bad ? ' · line stops at ' + moveLabel(cur, cur.badAt.ply, cur.badAt.san) + ' (not a legal move here)' : '');
  drawMoves(); show(); prStep();
}
/* ---------- engine evaluation (Stockfish) ---------- */
const EVAL_MS = 2000; // thinking time per position; autoplay waits this long at the end of a line
// Evaluate the position on the board and show it in the note under the controls, from your side.
// Saved evaluations per position (posKey -> {k: 'cp'|'mate', v, d: depth, pv: [uci]}, score from the
// side to move). The repertoire rarely changes, so a position is only calculated once; they sync
// with progress (the deeper evaluation wins).
let EV = load('rp-evals', {});
const saveEV = () => { store('rp-evals', EV); syncDirty('progress'); };
const savedEval = (L, i) => EV[posKeys(L)[i]];
// fresh: calculate again even if there is a saved evaluation (the ⚖ Evaluate button)
function evaluate(fresh) {
  const L = cur, at = mi, fen = L.pos[at], key = posKeys(L)[at], here = () => cur === L && mi === at;
  const over = gameOverText(fen);
  if (over) { note('<b>' + over + '</b>'); return; }
  const btn = (id, t) => ' <button id="' + id + '" style="padding:3px 10px;min-height:0;font-size:13px">' + t + '</button>';
  const put = (i, how) => {
    if (!here() || !i) return;
    const s = forSide(i, fen, L.side), done = how !== 'thinking…';
    note('Stockfish: <b>' + scoreText(s) + '</b> for you · ' + pvSan(fen, i.pv) + ' <span class="sub">(depth ' + i.depth + (how ? ', ' + how : '') + ')</span>'
      + (how === 'saved' ? btn('evre', '↻ Recalculate') : '')
      + (done && !S.eng ? btn('evauto', 'Evaluate line ends automatically') : ''));
  };
  const e = EV[key];
  if (e && !fresh) { put({ kind: e.k, value: e.v, depth: e.d, pv: e.pv }, 'saved'); return; }
  note('Stockfish is thinking…');
  analyse(fen, { ms: EVAL_MS, onInfo: i => put(i, 'thinking…') })
    .then(i => {
      if (i && (!EV[key] || i.depth >= EV[key].d)) { EV[key] = { k: i.kind, v: i.value, d: i.depth, pv: i.pv.slice(0, 8) }; saveEV(); }
      put(i, '');
    })
    .catch(e => { if (here()) note('Stockfish could not run: ' + e.message + '.'); });
}
// ⚖ Evaluate: the saved evaluation if there is one (with ↻ Recalculate), else calculate
$('#evgo').onclick = () => { if (cur && !practicing()) evaluate(false); };

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
function mkOrder() {
  order = pool.map((_, i) => i);
  if (anchor) { if (S.shuf) shuffle(order); return; }
  if (spaced()) { order = smartOrder(pool, edges); return; }
  if (S.skip) {
    const u = order.filter(i => !done(pool[i]));
    if (u.length) order = u;
    else { pool.forEach(l => { seen.delete(l.id); posKeys(l).forEach(k => seenPos.delete(k)); }); saveSeen(); savePos(); }
  }
  if (S.shuf) shuffle(order);
}
function setPool(ci) { baseCi = ci; anchor = null; PE = null; pool = base(); oi = 0; lastG = -1; mkOrder(); loadLine(); }
function nextLine(auto) {
  if (spaced() && !anchor) { mkOrder(); if (auto && !S.loop && linePriority(pool[order[0]], edges) < 1) return false; oi = 0; }
  else if (oi + 1 >= order.length) { if (auto && !S.loop) return false; mkOrder(); oi = 0; }
  else oi++;
  skipDone(); loadLine(); return true;
}
function prevLine() { oi = oi > 0 ? oi - 1 : order.length - 1; loadLine(); }

/* ---------- playback ---------- */
function tick() {
  clearTimeout(timer); if (!playing) return;
  const end = mi >= cur.n;
  timer = setTimeout(() => {
    if (end) { if (!nextLine(true)) { setPlay(false); return; } } else { mi++; show(true); }
    tick();
    // the last move stays up as long as any other move; the pause between lines comes on top
  }, end ? (S.spd + S.pau) * 1000 + (S.eng && !savedEval(cur, mi) ? EVAL_MS : 0) : (mi === 0 ? 900 : S.spd * 1000));
}
async function setPlay(v) {
  playing = v; if (v) unlockAudio(); $('#pp').innerHTML = v ? PAUSE : PLAY;
  if (v) tick(); else clearTimeout(timer);
  try {
    if (v && S.stay && navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => wake = null); }
    if (!v && wake) { wake.release(); wake = null; }
  } catch (e) { /* wake lock refused */ }
}
function step(d) { const w = playing, o = mi; mi = Math.max(0, Math.min(cur.n, mi + d)); show(mi === o + 1); if (w) tick(); }

/* ---------- loading ---------- */
const TX = { w: '', b: '' };
try {
  TX.w = localStorage.getItem('rp-pgn-w') || ''; TX.b = localStorage.getItem('rp-pgn-b') || '';
  // the first version stored one PGN under 'rp-pgn': move it to the White slot once
  const old = localStorage.getItem('rp-pgn');
  if (old) { if (!TX.w && !TX.b) { TX.w = old; localStorage.setItem('rp-pgn-w', old); } localStorage.removeItem('rp-pgn'); }
} catch (e) { /* no storage */ }
let REPC = {};
const repFor = c => REPC[c] || (REPC[c] = buildRepIndex(lines, c));
// Per-side import options; the stored PGN is re-parsed with them on every load.
const OPT = { w: { mainOnly: false }, b: { mainOnly: false }, ...load('rp-pgnopt', {}) };
const SKIP = { w: 0, b: 0 };
// Moves removed from the repertoire, per side: [{k: edge key, label: '3.Bc4'}]. The stored PGN is
// not changed; removals are applied on every load, so they can be undone.
const RM = { w: [], b: [], ...load('rp-removed', {}) };
const saveRM = () => { store('rp-removed', RM); syncDirty('state'); };
// Moves added in the app, per side: [{cn: chapter name, sans: moves from the chapter's start}].
// Like removals they are kept next to the PGN and applied on load; the export includes them.
const ADD = { w: [], b: [], ...load('rp-added', {}) };
const saveADD = () => { store('rp-added', ADD); syncDirty('state'); };
let delArm = null; // side whose "Remove repertoire" button waits for the confirming tap
function buildAll() {
  lines = []; chapters = []; REPC = {}; TSIG = '';
  const counts = [0, 0];
  ['w', 'b'].forEach((sd, x) => {
    SKIP[sd] = 0;
    if (!TX[sd]) return;
    const r = buildLines(TX[sd], sd, chapters.length, OPT[sd]);
    if (ADD[sd].length) addLines(r, ADD[sd], sd, chapters.length);
    if (RM[sd].length) r.lines = removeMoves(r.lines, new Set(RM[sd].map(x => x.k))).lines;
    followTranspositions(r.lines); // lines that stop where another move order goes on, go on too
    chapters.push(...r.chapters); lines.push(...r.lines); counts[x] = r.lines.length; SKIP[sd] = r.skipped;
  });
  renumber(lines, chapters);
  return counts;
}
function impStatus() {
  const one = sd => { const n = lines.filter(l => l.side === sd).length; return n ? n + (n === 1 ? ' line' : ' lines') + (SKIP[sd] ? ' (' + SKIP[sd] + ' alternative move' + (SKIP[sd] > 1 ? 's' : '') + ' skipped)' : '') : 'not loaded'; };
  // lines that stop early because a move in the PGN can't be played
  const bad = lines.filter(l => prepare(l).bad);
  $('#impst').textContent = 'White: ' + one('w') + ' \u00b7 Black: ' + one('b') + (bad.length
    ? '. ' + bad.length + (bad.length > 1 ? ' lines stop' : ' line stops') + ' early at a move that isn\u2019t legal there, e.g. ' + moveLabel(bad[0], bad[0].badAt.ply, bad[0].badAt.san) + ' in \u201c' + bad[0].name.replace(/^. /, '') + '\u201d.'
    : '');
  const n = RM[$('#side').value].length;
  const na = ADD[$('#side').value].length;
  $('#rmrestore').classList.toggle('hide', !n); $('#rmrestore').textContent = 'Restore ' + n + ' removed move' + (n > 1 ? 's' : '');
  const sd = $('#side').value, ls = lines.filter(l => l.side === sd);
  $('#pgnrow').classList.toggle('hide', !ls.length);
  if (delArm !== sd) { delArm = null; $('#repdel').textContent = '\ud83d\uddd1 Remove repertoire'; }
  $('#pgnst').textContent = ls.length ? 'Your ' + (sd === 'b' ? 'Black' : 'White') + ' repertoire as it is now (' + ls.length + (ls.length === 1 ? ' line' : ' lines') + (na ? ', with ' + na + (na === 1 ? ' addition' : ' additions') + ' made in the app' : '') + (n || SKIP[sd] ? ', without removed or skipped moves' : '') + ')' : '';
}
/* ---------- export the live repertoire as PGN ---------- */
const exportName = sd => 'repertoire-' + (sd === 'b' ? 'black' : 'white') + '-' + new Date().toISOString().slice(0, 10) + '.pgn';
$('#pgnexp').onclick = async () => {
  const sd = $('#side').value, text = writePgn(lines, chapters, sd), name = exportName(sd), type = 'application/x-chess-pgn';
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
  try { await navigator.clipboard.writeText(writePgn(lines, chapters, $('#side').value)); $('#pgnst').textContent = 'PGN copied to the clipboard'; }
  catch (e) { $('#pgnst').textContent = 'This browser didn\u2019t allow copying; use Export PGN instead.'; }
};
function refreshPlayer(resume) {
  fillChapters();
  setPlay(false); if (!(resume && resumeAt())) setPool(-1); rvRender();
}
// Where you were (this device): the chapter, and in view modes the line and move, to pick up from next time.
// Synced with progress, so another device opens where you left off, as long as you haven't started there yet.
let atT = null, touched = false; // touched: you've tapped or typed since the app opened (or came back to the front)
document.addEventListener('pointerdown', () => { touched = true; }, true);
document.addEventListener('keydown', () => { touched = true; }, true);
document.addEventListener('change', () => { touched = true; }, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') touched = false; });
function saveAt() {
  if (!cur || (QZ && QZ.on) || !touched) return; // only where you went yourself (not where the app put you)
  const a = { c: baseCi >= 0 ? chapters[baseCi].name : null, id: cur.id, mi };
  clearTimeout(atT); atT = setTimeout(() => {
    const o = load('rp-at', null);
    if (o && o.c === a.c && o.id === a.id && o.mi === a.mi) return;
    store('rp-at', { ...a, t: Date.now() }); syncDirty('progress');
  }, 300);
}
function resumeAt() {
  const a = load('rp-at', null); if (!a) return false;
  const ci = a.c ? chapters.findIndex(c => c.name === a.c && c.count) : -1;
  if (a.c && ci < 0) return false; // that chapter is gone
  baseCi = ci; $('#chap').value = String(ci); anchor = null; PE = null; pool = base(); oi = 0; lastG = -1; mkOrder();
  const L = S.mode !== 'practice' && pool.find(l => l.id === a.id); // practice starts at what's due
  if (L) jumpTo(L, Math.min(a.mi, L.n)); else loadLine();
  return true;
}
function fillChapters() {
  $('#chap').innerHTML = `<option value="-1">All chapters (${lines.length} ${lines.length === 1 ? 'line' : 'lines'})</option>` + chapters.map((c, i) => c.count ? `<option value="${i}">${c.name.replace(/</g, '&lt;')} (${c.count})</option>` : '').join('');
  $('#chap').value = String(baseCi);
}
// After removing or restoring moves: rebuild, then go back to position `key` (if it still exists).
function rebuildAt(key, msg) {
  buildAll(); impStatus(); fillChapters(); rvRender();
  if (baseCi >= 0 && !chapters[baseCi].count) { baseCi = -1; $('#chap').value = '-1'; }
  if (playing) setPlay(false);
  if (!lines.length) { $('#load2').click(); return; }
  const l = lineThrough(base(), key) || lineThrough(lines, key);
  if (l) jumpTo(l, posKeys(l).indexOf(key)); else setPool(baseCi);
  if (msg) $('#expath').innerHTML = msg;
}
// Remove the move on the board (and everything after it) from the repertoire. Two taps to confirm.
let rmArm = null;
$('#rmmv').onclick = () => {
  if (!cur || mi < 1) return;
  const k = edgeKeys(cur)[mi], sd = cur.side, b = $('#rmmv');
  const label = plyNumber(cur, mi) + (isWhitePly(cur, mi) ? '.' : '\u2026') + cur.mv[mi].san;
  if (rmArm !== k) {
    const n = lines.filter(l => l.side === sd && edgeKeys(l).includes(k)).length;
    rmArm = k; b.textContent = 'Remove ' + label + ' (' + n + ' line' + (n > 1 ? 's' : '') + ')? Tap again';
    clearTimeout(b.t); b.t = setTimeout(() => { rmArm = null; b.textContent = '\ud83d\uddd1 Remove move'; }, 4000);
    return;
  }
  rmArm = null; clearTimeout(b.t); b.textContent = '\ud83d\uddd1 Remove move';
  RM[sd].push({ k, label }); saveRM();
  rebuildAt(posKeys(cur)[mi - 1], 'Removed ' + label + ' from your ' + (sd === 'b' ? 'Black' : 'White') + ' repertoire. <button id="rmundo" style="padding:3px 12px;min-height:0;font-size:13px">Undo</button>');
};
// A short note under the board controls (until the position changes).
function note(html) {
  $('#note').innerHTML = html; $('#note').classList.remove('hide');
  $('#note').style.setProperty('--ctlh', $('.ctl').offsetHeight + 'px'); // pinned just below the controls on phones
}
const hideNote = () => $('#note').classList.add('hide');
// Add the move just played on the board (PEND) to the line on the board, in its chapter.
let PEND = null, LASTADD = null;
function addMove() {
  if (!PEND || PEND.L !== cur || PEND.mi !== mi) return;
  const { m } = PEND; PEND = null;
  addToRepertoire(cur, mi, [m.san], true);
}
// Add moves (SAN) played at ply `at` of line L, in L's chapter; go: then show the first one.
function addToRepertoire(L, at, sans, go) {
  addPaths(L, at, sans.map(san => [...L.sans.slice(0, at), san]));
  let key = posKeys(L)[at];
  if (go) { const c2 = new Chess(L.pos[at]); c2.move(sans[0]); key = posKey(c2.fen()); }
  const what = sans.length === 1 ? moveLabel(L, at + 1, sans[0]) : sans.length + ' replies';
  rebuildAt(key);
  addedNote(L.side, what);
}
const addedNote = (sd, what) => note('Added ' + what + ' to your ' + (sd === 'b' ? 'Black' : 'White') + ' repertoire. <button id="addundo" style="padding:3px 12px;min-height:0;font-size:13px">Undo</button>');
// Add whole move paths (SAN, from the start of L's chapter) to L's chapter, as one undoable step.
function addPaths(L, at, paths) {
  const sd = L.side;
  LASTADD = { sd, add: ADD[sd].slice(), rm: RM[sd].slice(), key: posKeys(L)[at] };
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
function undoAdd() {
  if (!LASTADD) return;
  const { sd, add, rm, key } = LASTADD; LASTADD = null;
  ADD[sd] = add; RM[sd] = rm; saveADD(); saveRM();
  rebuildAt(key);
  note('The added move is gone again.');
}
$('#expath').onclick = e => {
  if (!e.target.closest('#rmundo')) return;
  const sd = cur ? cur.side : 'w', last = RM[sd].pop(); if (!last) return; saveRM();
  rebuildAt(posKeys(cur)[mi], 'Restored ' + last.label + '.');
};
// Remove the selected side's repertoire from the app (two taps). Progress is kept, so
// importing the same repertoire again brings it back.
$('#repdel').onclick = () => {
  const sd = $('#side').value, nm = sd === 'b' ? 'Black' : 'White', b = $('#repdel');
  if (delArm !== sd) {
    delArm = sd; b.textContent = 'Remove your ' + nm + ' repertoire? Tap again';
    clearTimeout(b.t); b.t = setTimeout(() => { delArm = null; b.textContent = '\ud83d\uddd1 Remove repertoire'; }, 4000);
    return;
  }
  clearTimeout(b.t); delArm = null;
  TX[sd] = ''; RM[sd] = []; saveRM();
  try { localStorage.removeItem('rp-pgn-' + sd); } catch (e) { /* no storage */ }
  syncDirty('pgn-' + sd);
  setPlay(false); buildAll(); impStatus(); rvRender();
  if (lines.length) refreshPlayer(); else { cur = null; $('#back').classList.add('hide'); }
  $('#impst').textContent = nm + ' repertoire removed. ' + $('#impst').textContent;
};
$('#rmrestore').onclick = () => { const sd = $('#side').value; RM[sd] = []; saveRM(); buildAll(); impStatus(); if (lines.length) refreshPlayer(); };
function start(text, side, resume) {
  if (text !== undefined) {
    const prev = TX[side]; TX[side] = text; const r = buildAll();
    if (!r[side === 'w' ? 0 : 1]) { TX[side] = prev; buildAll(); impStatus(); $('#impst').textContent = 'No readable lines in that PGN. ' + $('#impst').textContent; return false; }
    try { localStorage.setItem('rp-pgn-' + side, text); } catch (e) { /* full */ }
    syncDirty('pgn-' + side);
  } else buildAll();
  impStatus(); if (!lines.length) return false;
  $('#empty').classList.add('hide'); $('#player').classList.remove('hide'); ['#load2', '#glb', '#pop'].forEach(x => $(x).classList.remove('hide'));
  refreshPlayer(resume); return true;
}
// "Skip alternative moves for my side": a per-side setting, applied right away to a loaded repertoire.
const syncMainOnly = () => { $('#mainonly').checked = !!OPT[$('#side').value].mainOnly; impStatus(); };
$('#side').onchange = syncMainOnly;
$('#mainonly').onchange = e => {
  const sd = $('#side').value; OPT[sd] = { ...OPT[sd], mainOnly: e.target.checked }; store('rp-pgnopt', OPT); syncDirty('state');
  if (!TX[sd]) return;
  buildAll(); impStatus(); if (lines.length) refreshPlayer();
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
$('#load2').onclick = () => { setPlay(false); $('#player').classList.add('hide'); $('#empty').classList.remove('hide'); $('#load2').classList.add('hide'); $('#glb').classList.add('hide'); $('#pop').classList.add('hide'); document.body.classList.remove('glance'); $('#back').classList.toggle('hide', !lines.length); impStatus(); };

/* ---------- controls ---------- */
$('#pp').onclick = () => { if (!playing && mi >= cur.n && cur.n === 0) return; setPlay(!playing); };
$('#sf').onclick = () => step(1); $('#sb').onclick = () => step(-1);
$('#nl').onclick = () => { nextLine(); if (playing) tick(); }; $('#pl').onclick = () => { prevLine(); if (playing) tick(); };
$('#fl').onclick = () => { flip = !flip; show(); };
$('#exgo').onclick = () => setAnchor(cur, mi);
$('#exroot').onclick = () => { if (cur) { mi = 0; show(); } };
$('#exoff').onclick = () => setPool(baseCi);
/* ---------- moving pieces: tap a piece then a square, or drag it ---------- */
function clearSel() { sel = null; $('#board').querySelectorAll('.sel,.tgt,.cap,.over').forEach(x => x.classList.remove('sel', 'tgt', 'cap', 'over')); }
// Select a piece and show where it can go. Returns false if it has no legal moves.
function selectSq(s) {
  clearSel();
  const b = $('#board'), mv = new Chess(cur.pos[mi]).moves({ square: s, verbose: true });
  if (!mv.length) return false;
  sel = s; b.querySelector('[data-s="' + s + '"]').classList.add('sel');
  mv.forEach(m => { const t = b.querySelector('[data-s="' + m.to + '"]'); if (t) { t.classList.add('tgt'); if (m.flags.includes('c') || m.flags.includes('e')) t.classList.add('cap'); } });
  return true;
}
// Try the move from -> to. Returns false if it isn't a legal move.
function tryMove(from, to) {
  const fen = cur.pos[mi], cands = new Chess(fen).moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!cands.length) return false;
  if (practicing()) return PR.wait ? prMove(cands) : (clearSel(), true); // ignore moves while the app plays
  if (QZ && QZ.on && !QZ.done) {
    if (!Q.isRepertoireMove(QZ.o, cands.map(m => m.san))) { Q.miss(QZ); clearSel(); $('#qzm').textContent = '✗ ' + cands[0].san + ' isn’t your repertoire move here — try again, or show the answer.'; return true; }
    qzDone(true);
  }
  const key = posKeys(cur)[mi];
  for (const m of cands) {
    const c2 = new Chess(fen); c2.move(m); const nk = posKey(c2.fen());
    if (mi < cur.n && posKeys(cur)[mi + 1] === nk) { clearSel(); if (playing) setPlay(false); mi++; show(); return true; }
    for (const src of [pool, base()]) for (const l of src) { const K = posKeys(l); for (let i = 0; i < l.n; i++) if (K[i] === key && K[i + 1] === nk) { clearSel(); jumpTo(l, i + 1); return true; } }
  }
  clearSel();
  const m = cands.find(c => c.promotion === 'q') || cands[0];
  PEND = { L: cur, mi, m };
  note('\u201c' + m.san + '\u201d isn\u2019t in your repertoire here. <button id="addmv" class="p" style="padding:3px 12px;min-height:0;font-size:13px">+ Add to repertoire</button>');
  return true;
}
// Pointer events cover mouse, touch and pen. A press that moves more than a few pixels
// becomes a drag; otherwise it behaves like a tap.
let drag = null;
const sqAt = (doc, x, y) => { const e = doc.elementFromPoint(x, y); const q = e && e.closest('.sq'); return q && q.closest('#board') ? q : null; };
function endDrag() {
  if (!drag) return;
  if (drag.ghost) drag.ghost.remove();
  if (drag.sq) drag.sq.classList.remove('dragging');
  drag = null;
}
function onDown(e) {
  if (e.button > 0 || !cur) return;
  const sq = e.target.closest('.sq'); if (!sq) return;
  const s = sq.dataset.s;
  e.preventDefault();
  if (sel && sel !== s && tryMove(sel, s)) return;            // second tap of tap-tap
  const was = sel === s;
  if (!selectSq(s)) { clearSel(); return; }
  drag = { from: s, sq, x: e.clientX, y: e.clientY, was, ghost: null, id: e.pointerId };
  try { $('#board').setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ }
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    const pc = drag.sq.querySelector('svg'); if (!pc) return;
    const doc = drag.sq.ownerDocument, w = drag.sq.getBoundingClientRect().width;
    drag.ghost = pc.cloneNode(true); drag.ghost.classList.add('ghost');
    Object.assign(drag.ghost.style, { width: w + 'px', height: w + 'px' });
    doc.body.appendChild(drag.ghost); drag.sq.classList.add('dragging'); drag.w = w;
  }
  drag.ghost.style.transform = 'translate(' + (e.clientX - drag.w / 2) + 'px,' + (e.clientY - drag.w / 2) + 'px)';
  const over = sqAt(drag.sq.ownerDocument, e.clientX, e.clientY);
  $('#board').querySelectorAll('.over').forEach(x => x !== over && x.classList.remove('over'));
  if (over && over.classList.contains('tgt')) over.classList.add('over');
}
function onUp(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag, doc = d.sq.ownerDocument; endDrag();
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
  if (pw) { pw.close(); return; }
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
    el.before(ph); w.document.body.appendChild(el); pw = w;
    w.addEventListener('pagehide', () => { const e2 = w.document.querySelector('#player'); pw = null; if (e2) ph.before(e2); ph.remove(); });
  } catch (e) { $('#lsub').textContent = 'Pop-out is not available in this browser or page.'; }
};
$('#exmv').onclick = e => { const x = e.target.closest('button'); if (!x || x.dataset.k === undefined) return; const c = exKids[+x.dataset.k]; if (c) jumpTo(c.l, c.i + 1); };
$('#chap').onchange = e => { setPool(+e.target.value); if (playing) tick(); };
$('#mv').onclick = e => { const i = e.target.dataset && e.target.dataset.i; if (i) { mi = +i; show(); if (playing) tick(); } };
const uiSync = []; // functions that put S back into the controls (after settings arrive from another device)
function bind(id, key, fmt) {
  const el = $('#' + id), out = $('#' + id + 'v'); el.value = S[key]; S[key] = +el.value;
  const u = () => { if (out) out.textContent = fmt(S[key]); }; u();
  el.oninput = () => { S[key] = +el.value; u(); save(); };
  uiSync.push(() => { el.value = S[key]; u(); });
}
bind('spd', 'spd', v => (Math.round(v * 100) / 100) + 's'); bind('pau', 'pau', v => (Math.round(v * 10) / 10) + 's');
$('#mode').value = S.mode; uiSync.push(() => { $('#mode').value = S.mode; applyMode(); }); $('#mode').onchange = e => { S.mode = e.target.value; save(); applyMode(); if (pool.length) { mkOrder(); oi = 0; loadLine(); } };
let rt;
$('#rst').onclick = e => {
  const b = e.target;
  if (b.dataset.arm) { resetAt = Date.now(); store('rp-reset-at', resetAt); seen.clear(); saveSeen(); seenPos.clear(); savePos(); edges = {}; saveEdges(); delete b.dataset.arm; b.textContent = 'Reset progress'; clearTimeout(rt); if (pool.length) { mkOrder(); oi = 0; loadLine(); } }
  else { b.dataset.arm = 1; b.textContent = 'Tap again to confirm'; rt = setTimeout(() => { delete b.dataset.arm; b.textContent = 'Reset progress'; }, 3000); }
};
for (const k of ['shuf', 'loop', 'stay', 'skip', 'snd', 'say', 'eng']) {
  const el = $('#' + k); el.checked = S[k]; uiSync.push(() => { el.checked = S[k]; });
  el.onchange = () => { S[k] = el.checked; save(); if (k === 'snd' || k === 'say') unlockAudio(); if ((k === 'shuf' || k === 'skip') && pool.length) { mkOrder(); oi = 0; loadLine(); } if (k === 'stay' && playing) { setPlay(false); setPlay(true); } };
}
document.addEventListener('keydown', e => {
  if (!cur || $('#player').classList.contains('hide') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); if (!practicing()) setPlay(!playing); }
  else if (practicing() && /Arrow(Left|Right)/.test(e.key)) return;
  else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'n' || e.key === 'N') { nextLine(); if (playing) tick(); }
  else if (e.key === 'p' || e.key === 'P') { prevLine(); if (playing) tick(); }
  else if (e.key === 'f' || e.key === 'F') { flip = !flip; show(); }
  else if (e.key === 'g' || e.key === 'G') $('#glb').click();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && playing && S.stay && !wake) { setPlay(false); setPlay(true); } });

/* ---------- Lichess game review (one or more accounts) ---------- */
// accs: [{u, last}] (last = newest game time fetched for that account); games are tagged with
// their account (g.a, lowercase). REV: keys of games already reviewed (the review only shows the rest);
// af: account filter ('' = all accounts).
const RV = { accs: [], games: [], checked: 0, reviewed: [], af: '', res: null, busy: false, ...migrateReview(load('rp-lichess', {})) };
const REV = new Set(RV.reviewed);
const FED = new Set(RV.fed || []); // games whose mistakes were already added to practice
const rvStore = () => store('rp-lichess', { accs: RV.accs, games: RV.games, checked: RV.checked, reviewed: capReviewed([...REV]), fed: capReviewed([...FED]), af: RV.af });
const rvSave = () => { rvStore(); syncDirty('state'); };
const accName = a => (RV.accs.find(x => x.u.toLowerCase() === a) || { u: a }).u;
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const smallBtn = (id, t, p) => '<button id="' + id + '"' + (p ? ' class="p"' : '') + ' style="padding:3px 12px;min-height:0;font-size:13px;margin-left:6px">' + t + '</button>';
function markReviewed(keys) { let n = 0; for (const k of keys) if (!REV.has(k)) { REV.add(k); n++; } if (n) rvSave(); return n; }
let accArm = null, addOpen = false; // account whose × waits for the confirming tap; "+ Add account" opened
function rvAccounts() {
  $('#rvaccs').innerHTML = RV.accs.map(x => '<span class="acc">' + esc(x.u) + ' <button data-u="' + esc(x.u) + '" title="Remove this account">' + (accArm === x.u ? 'Remove?' : '×') + '</button></span>').join('')
    + (RV.accs.length ? '<button id="rvplus" style="padding:3px 12px;min-height:0;font-size:13px">+ Add account</button>' : '');
  // the username box is only needed to link an account
  $('#rvaddrow').classList.toggle('hide', RV.accs.length > 0 && !addOpen);
  $('#rvfilt').classList.toggle('hide', !RV.games.length);
  if (!RV.accs.some(x => x.u.toLowerCase() === RV.af)) RV.af = '';
  $('#rva').classList.toggle('hide', RV.accs.length < 2);
  $('#rva').innerHTML = '<option value="">All accounts</option>' + RV.accs.map(x => '<option value="' + esc(x.u.toLowerCase()) + '">' + esc(x.u) + '</option>').join('');
  $('#rva').value = RV.af;
}
function rvRender() {
  rvAccounts();
  const out = $('#rvout'), cf = $('#rvc').value;
  if (!RV.accs.length) { out.innerHTML = '<div class="sub">Add your Lichess username to review your games against your repertoire.</div>'; RV.res = null; $('#rvnew').textContent = ''; return; }
  if (!lines.length) { out.innerHTML = '<div class="sub">Load a repertoire to review your games against it.</div>'; RV.res = null; return; }
  // Games with nothing to review (stayed in the repertoire, or never reached it) count as reviewed.
  const pend = toReview(RV.games, REV), ps = summarize(pend, repFor);
  const issue = new Set(['dev', 'opp', 'end'].flatMap(t => ps.rows[t].flatMap(o => o.ids)));
  markReviewed(pend.filter(g => !issue.has(gameKey(g))).map(gameKey));
  // Where you left your repertoire in a game, the repertoire move becomes due in practice (once per game).
  let fed = 0;
  for (const o of ps.rows.dev) {
    const fresh = o.ids.filter(k => !FED.has(k));
    if (!fresh.length) continue;
    for (const k of repertoireMoveKeys(lines.filter(l => l.side === o.c), o.r.key, o.r.exp)) { recordGameMistake(edges, k); fed++; }
    fresh.forEach(k => FED.add(k));
  }
  if (fed) {
    saveEdges(); rvSave(); if (TAB === 'progress') renderStats();
    const st = $('#rvst'); // added to the status line, after e.g. "Linked Bob · 20 games fetched."
    st.textContent = (st.textContent ? st.textContent + ' ' : '') + fed + (fed > 1 ? ' moves' : ' move') + ' from your games added to practice.';
  }
  $('#rvnew').textContent = issue.size ? ' · ' + issue.size + ' to review' : '';
  // only games still to review (no list of older games)
  const G = pend.filter(g => issue.has(gameKey(g))).filter(g => (!cf || g.c === cf) && (!RV.af || g.a === RV.af));
  if (!G.length) {
    out.innerHTML = '<div class="sub">' + (RV.games.length && (cf || RV.af) && issue.size ? 'Nothing to review for this selection.' : 'Nothing to review — you’re all caught up.') + '</div>';
    RV.res = null; return;
  }
  const { rows } = summarize(G, repFor); RV.res = rows;
  const who = o => RV.accs.length > 1 ? ' · ' + esc(accName(o.a)) : '';
  const sec = (t, title, f) => {
    const a = rows[t];
    if (!a.length) return '';
    return '<h4>' + title + ' (' + a.reduce((n, o) => n + o.n, 0) + ')</h4>' + (a.map((o, i) =>
      '<div class="rvr" data-t="' + t + '" data-i="' + i + '"><div>' + f(o) + '</div><div class="sub">' + o.txt + ' · ×' + o.n + ' (W' + o.w + ' D' + o.d + ' L' + o.l + ')' + who(o) + ' · <a href="https://lichess.org/' + o.id + '/' + (o.c === 'w' ? 'white' : 'black') + '" target="_blank" rel="noopener">game</a></div></div>').join('') || '<div class="sub">None — nice.</div>');
  };
  out.innerHTML = '<div class="sub">' + G.length + ' game' + (G.length > 1 ? 's' : '') + ' to review' + smallBtn('rvmark', 'Mark all as reviewed') + '</div>'
    + sec('dev', '⚠ You left your repertoire' + (rows.dev.length ? smallBtn('qzgo', 'Quiz me', true) : ''), o => 'You played <b>' + o.r.san + '</b> instead of ' + (o.r.exp.join(', ') || '—'))
    + sec('opp', '↪ Opponent left your line early', o => 'They played <b>' + o.r.san + '</b>, which your repertoire doesn’t cover')
    + sec('end', '✓ You got to the end of a line', o => 'Line finished, then ' + (o.r.mine ? 'you' : 'they') + ' played <b>' + o.r.san + '</b>');
}
// Fetch new games for the given accounts, one request at a time (Lichess asks apps not to run
// several at once): the last 20 for a newly linked account, everything new since the last check
// after that. auto = quiet check when the app or the review is opened.
async function rvFetch(auto, only) {
  const st = $('#rvst'), accs = only ? RV.accs.filter(x => x.u === only) : RV.accs;
  if (!accs.length || RV.busy) return;
  if (auto && !shouldAutoCheck({ user: accs.length, online: navigator.onLine, lastCheck: RV.checked })) return;
  RV.busy = true; st.textContent = auto ? 'Checking Lichess for new games…' : 'Getting your last ' + FIRST_FETCH + ' games…';
  const per = [], errs = [];
  let added = 0;
  try {
    for (const acc of accs) {
      try {
        const r = await fetch(lichessGamesUrl(acc.u, fetchMax(acc), acc.last), { headers: { Accept: 'application/x-ndjson' } });
        if (!r.ok) throw new Error(r.status === 404 ? 'user not found' : r.status === 429 ? 'Lichess asks to wait a minute (rate limit)' : 'Lichess answered ' + r.status);
        const { games: add, last } = parseLichessGames(await r.text(), acc.u, acc.last);
        const have = new Set(RV.games.map(gameKey)), fresh = add.filter(g => !have.has(gameKey(g))).length;
        acc.last = last; RV.games = mergeGames(RV.games, add); added += fresh;
        per.push(acc.u + ': ' + fresh);
      } catch (e) { errs.push({ u: acc.u, msg: e.message }); }
    }
    if (!errs.length || per.length) RV.checked = Date.now();
    rvSave();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let msg = only ? 'Linked ' + only + ' · ' + added + ' game' + (added === 1 ? '' : 's') + ' fetched.'
      : (added ? added + ' new game' + (added > 1 ? 's' : '') + (accs.length > 1 ? ' (' + per.join(', ') + ')' : '') : 'No new games') + ' · checked ' + time;
    if (errs.length) msg += ' ' + errs.map(e => (accs.length > 1 ? e.u + ': ' : '') + e.msg).join('; ') + '.' + (navigator.onLine === false ? ' (you are offline)' : '');
    st.textContent = msg;
    rvRender();
    return errs;
  } finally { RV.busy = false; }
}
async function rvAdd() {
  const inp = $('#rvu'), u = inp.value.trim(), st = $('#rvst');
  if (!u) return;
  const next = addAccount(RV.accs, u);
  if (!next) { st.textContent = u + ' is already linked.'; return; }
  RV.accs = next; rvSave(); rvAccounts();
  const errs = await rvFetch(false, u) || [];
  if (errs.some(e => e.msg === 'user not found')) {   // don't keep a username Lichess doesn't know
    Object.assign(RV, removeAccount(RV, u)); rvSave(); rvRender();
    st.textContent = 'Lichess has no user called “' + u + '”.';
    return;
  }
  inp.value = ''; addOpen = false; rvAccounts();
}
$('#rvadd').onclick = rvAdd;
$('#rvu').addEventListener('keydown', e => { if (e.key === 'Enter') rvAdd(); });
$('#rvc').onchange = rvRender;
$('#rva').onchange = e => { RV.af = e.target.value; rvSave(); rvRender(); };
$('#rvaccs').onclick = e => {
  if (e.target.closest('#rvplus')) { addOpen = !addOpen; rvAccounts(); if (addOpen) $('#rvu').focus(); return; }
  const b = e.target.closest('button[data-u]'); if (!b) return;
  const u = b.dataset.u;
  if (accArm !== u) { accArm = u; rvAccounts(); clearTimeout(rvAccounts.t); rvAccounts.t = setTimeout(() => { accArm = null; rvAccounts(); }, 4000); return; }
  accArm = null; clearTimeout(rvAccounts.t);
  Object.assign(RV, removeAccount(RV, u)); rvSave(); rvRender();
  $('#rvst').textContent = 'Removed ' + u + ' and its games.';
};
$('#rv').addEventListener('toggle', () => { if ($('#rv').open) { rvRender(); rvFetch(true); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rvFetch(true); });
$('#rvout').onclick = e => {
  if (e.target.closest('a')) return;
  if (e.target.closest('#rvmark')) { if (RV.res) markReviewed(['dev', 'opp', 'end'].flatMap(t => RV.res[t].flatMap(o => o.ids))); rvRender(); return; }
  if (e.target.closest('#qzgo')) { if (RV.res && RV.res.dev.length) qzStart(RV.res.dev, 0); return; }
  const r = e.target.closest('.rvr'); if (!r || !RV.res) return;
  const o = RV.res[r.dataset.t][+r.dataset.i]; if (!o) return;
  if (r.dataset.t === 'dev') { qzStart(RV.res.dev, +r.dataset.i); return; }
  // looking at the position counts as reviewing it; the row disappears the next time the list is drawn
  markReviewed(o.ids); r.classList.add('done');
  const l = lineThrough(lines, o.r.key); if (!l) return;
  if (playing) setPlay(false);
  if (baseCi >= 0 && l.g !== baseCi) { $('#chap').value = '-1'; setPool(-1); }
  jumpTo(l, posKeys(l).indexOf(o.r.key));
  flip = o.c === 'b'; show(); drawArrows((o.r.mine ? 'R' : 'Y') + o.r.from + o.r.to);
};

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

/* ---------- mistake quiz ---------- */
let QZ = null;
// Bring the quiz card into view. On phones the side panel scrolls on its own and the quiz
// card sits at its top, so starting the quiz from the review list left it off-screen.
function qzReveal() {
  const panel = $('#player > div:last-child');
  if (panel && panel.scrollHeight > panel.clientHeight + 1) panel.scrollTop = 0;
  else $('#qz').scrollIntoView({ block: 'nearest' });
}
function qzStart(list, i) { QZ = Q.createQuiz(list, i); document.body.classList.add('quizon'); qzShow(); }
function qzShow() {
  while (QZ.o && !lineThrough(lines, QZ.o.r.key, QZ.o.c)) QZ.o = QZ.list[++QZ.i] || null;
  const o = QZ.o; if (!o) { qzEnd(); return; }
  const l = lineThrough(lines, o.r.key, o.c);
  QZ.done = false; QZ.tries = 0; if (playing) setPlay(false);
  if (baseCi >= 0) { $('#chap').value = '-1'; setPool(-1); }
  jumpTo(l, posKeys(l).indexOf(o.r.key)); flip = o.c === 'b'; show();
  document.body.classList.add('quizq'); $('#qz').classList.remove('hide'); $('#qzs').textContent = Q.scoreText(QZ);
  $('#qzm').textContent = Q.promptText(o);
  $('#qznext').classList.add('hide'); $('#qzshow').classList.remove('hide');
  qzReveal();
}
function qzDone(good) {
  Q.finish(QZ, good); markReviewed(QZ.o.ids || []); $('#qzs').textContent = Q.scoreText(QZ); document.body.classList.remove('quizq');
  $('#qzm').textContent = Q.resultText(QZ.o, good, QZ.tries);
  $('#qzshow').classList.add('hide'); $('#qznext').textContent = QZ.i + 1 < QZ.list.length ? 'Next' : 'Finish'; $('#qznext').classList.remove('hide');
  qzReveal();
}
function qzAnswer() { if (!QZ || !QZ.on || QZ.done) return; qzDone(false); drawArrows(Q.answerArrows(QZ.o)); }
function qzEnd() { document.body.classList.remove('quizq'); QZ.on = false; $('#qzm').textContent = 'Quiz finished: ' + QZ.good + ' of ' + QZ.seen + ' correct.'; $('#qzshow').classList.add('hide'); $('#qznext').classList.add('hide'); qzReveal(); }
function qzExit() {
  if (QZ) QZ.on = false;
  document.body.classList.remove('quizq', 'quizon'); $('#qz').classList.add('hide');
  rvRender(); $('#rv').open = true; $('#rvout').scrollIntoView({ block: 'start' }); // back to the review list
}
$('#qzshow').onclick = qzAnswer; $('#qznext').onclick = () => { Q.advance(QZ); qzShow(); }; $('#qzexit').onclick = qzExit;

/* ---------- repertoire tree ---------- */
let TSIG = '', TT = false; const TC = new Set();
function trLab(n, r, force) { const d = n.d - 1 + (r.black ? 1 : 0), w = d % 2 === 0, num = r.num + Math.floor(d / 2); return w ? num + '.' + n.san : (force ? num + '…' : '') + n.san; }
function trRow(n, r) {
  const run = [n]; let last = n;
  while (last.kids.length === 1 && !last.refs.length) { last = last.kids[0]; run.push(last); }
  const id = r.sd + ':' + n.key, col = TC.has(id), kids = last.kids.length > 0;
  const chips = run.map((x, i) => '<span class="tm" data-k="' + x.key + '">' + trLab(x, r, i === 0) + '</span>').join(' ')
    + (last.refs.length ? ' (' + last.refs.map(f => '<span class="tr" data-k="' + f.key + '">' + trLab(f, r, true) + ' →</span>').join(', ') + ')' : '');
  return '<div class="tn' + (col ? ' col' : '') + '" data-r="' + id + '"><div class="tr1">' + (kids ? '<span class="tg">' + (col ? '+' : '−') + '</span>' : '<span class="tg0"></span>') + '<div class="tmv">' + chips + '</div></div>'
    + (kids ? '<div class="tb">' + last.kids.map(c => trRow(c, r)).join('') + '</div>' : '') + '</div>';
}
function buildTree() {
  const by = {}; base().forEach(l => { (by[l.side || ''] = by[l.side || ''] || []).push(l); }); let h = '';
  for (const sd of Object.keys(by)) {
    const roots = buildGraph(by[sd], sd);
    h += '<div class="tn0" data-s="' + sd + '"><div class="sub" style="margin:4px 0"><b>' + (sd === 'b' ? '⚫ Black' : sd === 'w' ? '⚪ White' : 'Repertoire') + '</b></div>';
    roots.forEach((r, rk) => { const root = spanTree(r.g, rk); h += root.kids.map(c => trRow(c, r)).join(''); });
    h += '</div>';
  }
  $('#tree').innerHTML = h || '<div class="sub">No lines loaded.</div>';
}
function treeSync() {
  const sig = [baseCi, lines.length, TX.w.length, TX.b.length].join('|');
  if (sig !== TSIG) { TSIG = sig; buildTree(); }
  const t = $('#tree'); t.querySelectorAll('.tm.on').forEach(x => x.classList.remove('on'));
  const el = t.querySelector('.tm[data-k="' + posKeys(cur)[mi] + '"]'); if (!el) return;
  for (let n = el.closest('.tn'); n; n = n.parentElement.closest('.tn')) { if (n.classList.contains('col')) { n.classList.remove('col'); TC.delete(n.dataset.r); const g = n.querySelector(':scope>.tr1>.tg'); if (g) g.textContent = '−'; } }
  el.classList.add('on');
  const sc = t.scrollHeight > t.clientHeight + 2 ? t : t.parentElement, a = el.getBoundingClientRect(), b = sc.getBoundingClientRect(), top = b.top + (sc === t ? 0 : ($('.ctl') ? $('.ctl').offsetHeight : 0));
  if (a.top < top || a.bottom > b.bottom) sc.scrollTop += a.top - top - (b.bottom - top) / 3;
}
let TAB = 'moves';
function setTab(t) {
  TAB = t; TT = t === 'tree';
  $('#mv').classList.toggle('hide', t !== 'moves'); $('#tree').classList.toggle('hide', !TT); $('#stats').classList.toggle('hide', t !== 'progress'); $('#book').classList.toggle('hide', t !== 'book');
  $('#tabm').classList.toggle('p', t === 'moves'); $('#tabt').classList.toggle('p', TT); $('#tabp').classList.toggle('p', t === 'progress'); $('#tabb').classList.toggle('p', t === 'book');
  $('#tcol').classList.toggle('hide', !TT); $('#texp').classList.toggle('hide', !TT);
  if (TT) { TSIG = ''; treeSync(); }
  if (t === 'progress') renderStats();
  if (t === 'book') renderBook();
}
$('#tabm').onclick = () => setTab('moves'); $('#tabt').onclick = () => setTab('tree'); $('#tabp').onclick = () => setTab('progress'); $('#tabb').onclick = () => setTab('book');

/* ---------- opening book (Lichess opening explorer) ---------- */
// src: 'lichess' (players rated `rating` and up, blitz/rapid/classical) or 'masters'.
// token: a Lichess API token, only if the explorer asks for a login; kept on this device only.
const BK = { src: 'lichess', rating: 1600, token: '', cover: 200, ...load('rp-book', {}) };
const saveBK = () => store('rp-book', { src: BK.src, rating: BK.rating, token: BK.token, cover: BK.cover });
const BOOKC = new Map(); // url -> explorer answer (for this session)
let BOOK = null, bookT = null;
const bookSoon = () => { clearTimeout(bookT); bookT = setTimeout(renderBook, 250); };
async function fetchBook(url) {
  const r = await fetch(url, { headers: BK.token ? { Authorization: 'Bearer ' + BK.token } : {} });
  if (r.status === 401 || r.status === 403) { const e = new Error('Lichess asks for a login'); e.login = true; throw e; }
  if (r.status === 429) throw new Error('Lichess asks to wait a minute (rate limit)');
  if (!r.ok) throw new Error('Lichess answered ' + r.status);
  return r.json();
}
const pctTxt = x => Math.round(100 * x) + '%';
async function renderBook() {
  const el = $('#book');
  if (!cur || TAB !== 'book') return;
  const L = cur, at = mi, fen = L.pos[at], here = () => cur === L && mi === at && TAB === 'book';
  const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
  el.innerHTML = '<div class="row" style="gap:6px"><button id="bksrc" data-v="lichess" class="' + (BK.src === 'lichess' ? 'p' : '') + '" ' + small + '>Lichess players</button><button id="bksrc2" data-v="masters" class="' + (BK.src === 'masters' ? 'p' : '') + '" ' + small + '>Masters</button>'
    + (BK.src === 'lichess' ? '<select id="bkrating" ' + small + '>' + RATING_BUCKETS.map(b => '<option value="' + b + '"' + (b === bucketFor(BK.rating) ? ' selected' : '') + '>' + (b ? 'rated ' + b + '+' : 'all ratings') + '</option>').join('') + '</select>'
      + (RV.accs.length ? '<button id="bkme" ' + small + '>Use my Lichess rating</button>' : '') : '') + '</div>'
    + '<div id="bkbody" class="sub" style="margin-top:8px">' + (playing ? 'Pause to see the book for this position.' : 'Loading…') + '</div>';
  if (playing) return;
  const url = explorerUrl(BK.src, fen, { rating: BK.rating });
  let data = BOOKC.get(url);
  if (!data) {
    try { data = await fetchBook(url); BOOKC.set(url, data); }
    catch (e) {
      if (!here()) return;
      $('#bkbody').innerHTML = e.login
        ? 'The Lichess opening explorer asks for a Lichess login. <a href="https://lichess.org/account/oauth/token/create?description=Repertoire%20Trainer" target="_blank" rel="noopener">Create a token on Lichess</a> (no permissions needed) and paste it here:'
          + '<div class="row" style="margin-top:6px"><input id="bktok" class="inp" placeholder="lip_…" autocomplete="off"><button id="bksave" class="p">Save</button></div>'
        : 'Could not load the book: ' + esc(e.message) + (navigator.onLine === false ? ' (you are offline)' : '') + '.';
      return;
    }
  }
  if (!here()) return;
  const p = parseExplorer(data, L.side), mine = myPly(L, at + 1), K = posKeys(L)[at];
  // moves your repertoire already has here
  const have = new Set(lines.filter(l => l.side === L.side).map(l => { const j = posKeys(l).indexOf(K); return j >= 0 && j < l.n ? stripCheck(l.mv[j + 1].san) : null; }).filter(Boolean));
  const inRep = m => have.has(stripCheck(m.san));
  const common = mine ? [] : commonReplies(p.moves).filter(m => !inRep(m));
  BOOK = { L, at, p, common };
  $('#bkbody').innerHTML = (p.opening ? '<div class="bkop">' + esc(p.opening) + '</div>' : '')
    + (!p.total ? 'No games with this position in this database.'
      : '<div>' + shortCount(p.total) + ' games · ' + (mine ? 'your move: tap one to add it to your repertoire' : 'their move: tap one to add it, or add the common replies') + '</div>'
        + (common.length ? '<button id="bkcommon" class="p" style="padding:3px 10px;min-height:0;font-size:13px;margin:6px 0">Add replies played in ≥ ' + pctTxt(MIN_SHARE) + ' of games (' + common.length + ')</button>' : '')
        + p.moves.map((m, x) => '<div class="bkr" data-i="' + x + '"><b class="bks">' + esc(m.san) + (inRep(m) ? ' ✓' : '') + '</b>'
          + '<span class="bkn">' + pctTxt(m.share) + ' · ' + shortCount(m.n) + '</span>'
          + '<span class="bkbar" title="win ' + pctTxt(m.w) + ' / draw ' + pctTxt(m.d) + ' / loss ' + pctTxt(m.l) + ' for you"><i class="bw" style="width:' + pctTxt(m.w) + '"></i><i class="bd" style="width:' + pctTxt(m.d) + '"></i><i class="bl" style="width:' + pctTxt(m.l) + '"></i></span>'
          + '<span class="bkp">' + pctTxt(m.score) + '</span></div>').join('')
        + '<div class="sub" style="margin-top:4px">Bar and % are results for you (green win, grey draw, red loss). \u2713 = in your repertoire.</div>')
    + '<div id="bkbuild"></div>';
  renderBuild();
}

/* ---------- build from here: cover what you'll meet, by how often it comes up ---------- */
let BUILD = null; // {running, stop, msg, todo: [{path, fen, p}], num, black}
async function bookExplorer(fen) { // Lichess players at your level and above, cached; a short pause between requests
  const url = explorerUrl('lichess', fen, { rating: BK.rating });
  let d = BOOKC.get(url);
  if (!d) { d = await fetchBook(url); BOOKC.set(url, d); await new Promise(r => setTimeout(r, 150)); }
  return d;
}
const oneIn = p => '1 in ' + Math.max(1, Math.round(1 / p)).toLocaleString() + ' games';
function renderBuild() {
  const el = $('#bkbuild'); if (!el) return;
  const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
  const b = BUILD || {};
  // to-dos whose position has a move of yours by now are done
  const todo = (b.todo || []).filter(t => !lines.some(l => l.side === cur.side && (j => j >= 0 && j < l.n)(posKeys(l).indexOf(posKey(t.fen)))));
  el.innerHTML = '<h4>Build from here</h4><div class="sub">Covers the opponent\u2019s replies that come up in at least <select id="bkcover" ' + small + '>'
    + THRESHOLDS.map(n => '<option value="' + n + '"' + (n === BK.cover ? ' selected' : '') + '>1 in ' + n + '</option>').join('')
    + '</select> games at your level (Lichess players, rated ' + bucketFor(BK.rating) + '+), and lists where your move is needed.</div>'
    + '<div class="row" style="margin:6px 0">' + (b.running ? '<span class="sub">' + esc(b.msg || '') + '</span><button id="bkstop" ' + small + '>Stop</button>' : '<button id="bkrun" class="p" ' + small + '>Build</button>' + (b.msg ? '<span class="sub">' + b.msg + '</span>' : '')) + '</div>'
    + (todo.length ? '<div class="sub">Your move is needed here (most likely first):</div>' + todo.map((t, x) => '<div class="bkt"><span>' + esc(sanPath(t.path, b.num, b.black)) + '</span><span class="sub">' + oneIn(t.p) + '</span><button data-go="' + x + '" ' + small + '>Go</button></div>').join('') : '');
  b.shown = todo;
}
async function runBuild() {
  const L = cur, at = mi, side = L.side;
  BUILD = { running: true, stop: false, msg: 'Working out how often this position comes up\u2026', todo: [] }; renderBuild();
  try {
    // the chance of reaching this position: the opponent moves that lead here, by how often they're played
    let p = 1;
    for (let i = 0; i < at && !BUILD.stop; i++) if (!myPly(L, i + 1)) {
      const m = parseExplorer(await bookExplorer(L.pos[i]), side).moves.find(x => stripCheck(x.san) === stripCheck(L.mv[i + 1].san));
      p *= m ? m.share : 0;
    }
    const threshold = 1 / BK.cover;
    if (p < threshold) {
      BUILD = { running: false, msg: 'This position comes up in fewer than 1 in ' + BK.cover + ' games, so there is nothing to build.', todo: [] };
      return renderBuild();
    }
    const rep = new Map(); // your repertoire's moves per position
    for (const l of lines) if (l.side === side) { const K = posKeys(l); for (let i = 0; i < l.n; i++) (rep.get(K[i]) || rep.set(K[i], new Set()).get(K[i])).add(l.mv[i + 1].san); }
    const r = await buildCoverage({
      start: { fen: L.pos[at], path: L.sans.slice(0, at), p }, side, threshold,
      explorer: async f => parseExplorer(await bookExplorer(f), side).moves, repMoves: k => rep.get(k),
      onProgress: pr => { BUILD.msg = 'Looked at ' + pr.requests + ' positions, ' + pr.added + ' replies to add\u2026'; renderBuild(); },
      stopped: () => BUILD.stop,
    });
    if (r.add.length) { addPaths(L, at, r.add); rebuildAt(posKeys(L)[at]); addedNote(side, r.add.length + (r.add.length === 1 ? ' reply' : ' replies')); }
    BUILD = { running: false, todo: r.todo, num: L.num, black: L.black,
      msg: (r.add.length ? 'Added ' + r.add.length + (r.add.length === 1 ? ' reply' : ' replies') + '. ' : 'Nothing to add. ')
        + (r.todo.length ? r.todo.length + (r.todo.length === 1 ? ' position needs' : ' positions need') + ' your move.' : 'Everything that comes up this often is covered.')
        + (r.truncated ? ' Stopped after ' + r.requests + ' positions: tap Build again to go on.' : '') };
  } catch (e) {
    BUILD = { running: false, todo: [], msg: e.login ? 'The Lichess opening explorer asks for a login: see above.' : 'Could not build: ' + esc(e.message) + '.' };
  }
  renderBuild();
}
$('#book').onclick = async e => {
  const b = e.target.closest('button');
  if (b && b.dataset.v) { BK.src = b.dataset.v; saveBK(); renderBook(); return; }
  if (b && b.id === 'bkme') {
    b.textContent = 'Looking up…';
    try {
      const r = await fetch('https://lichess.org/api/user/' + encodeURIComponent(RV.accs[0].u));
      const rating = r.ok ? ratingFromUser(await r.json()) : null;
      if (rating) { BK.rating = rating; saveBK(); }
    } catch (err) { /* offline: keep the current band */ }
    renderBook(); return;
  }
  if (b && b.id === 'bksave') { BK.token = $('#bktok').value.trim(); saveBK(); BOOKC.clear(); renderBook(); return; }
  if (b && b.id === 'bkrun') { if (!practicing()) runBuild(); return; }
  if (b && b.id === 'bkstop') { if (BUILD) BUILD.stop = true; return; }
  if (b && b.dataset.go !== undefined) {
    const t = BUILD && BUILD.shown && BUILD.shown[+b.dataset.go]; if (!t) return;
    const k = posKey(t.fen), l = lineThrough(lines, k, cur.side);
    if (l) jumpTo(l, posKeys(l).indexOf(k));
    return;
  }
  if (!BOOK || BOOK.L !== cur || BOOK.at !== mi) return;
  if (b && b.id === 'bkcommon') { addToRepertoire(cur, mi, BOOK.common.map(m => m.san), false); return; }
  const row = e.target.closest('.bkr'); if (!row) return;
  const m = BOOK.p.moves[+row.dataset.i]; if (!m) return;
  // in the repertoire already: go there; otherwise add it and go there
  const K = posKeys(cur)[mi];
  const l = lines.find(x => x.side === cur.side && (j => j >= 0 && j < x.n && stripCheck(x.mv[j + 1].san) === stripCheck(m.san))(posKeys(x).indexOf(K)));
  if (l) jumpTo(l, posKeys(l).indexOf(K) + 1); else addToRepertoire(cur, mi, [m.san], true);
};
$('#book').onchange = e => {
  if (e.target.id === 'bkrating') { BK.rating = +e.target.value; saveBK(); renderBook(); }
  if (e.target.id === 'bkcover') { BK.cover = +e.target.value; saveBK(); }
};

/* ---------- progress overview ---------- */
const pct = (n, all) => all ? Math.round(100 * n / all) : 0;
function statBar(c) {
  return '<div class="sbar" title="' + c.known + ' known, ' + c.learning + ' learning, ' + c.due + ' due, ' + c.new + ' new"><i class="k" style="width:' + pct(c.known, c.all) + '%"></i><i class="l" style="width:' + pct(c.learning, c.all) + '%"></i><i class="d" style="width:' + pct(c.due, c.all) + '%"></i></div>';
}
let WEAK = [];
function renderStats() {
  if (!lines.length) { $('#stats').innerHTML = '<div class="sub">Load a repertoire first.</div>'; return; }
  const s = progressStats(lines, chapters, edges), t = s.total;
  WEAK = weakMoves(lines, edges, 10);
  const small = 'style="padding:3px 12px;min-height:0;font-size:13px"';
  $('#stats').innerHTML = '<div><b>Your moves:</b> ' + t.known + ' known \u00b7 ' + t.learning + ' learning \u00b7 ' + t.due + ' due \u00b7 ' + t.new + ' new <span class="sub">(of ' + t.all + ')</span></div>' + statBar(t)
    + '<div class="sub" style="margin:4px 0 10px"><span class="sk"></span> known <span class="sl"></span> learning <span class="sd"></span> due now <span class="sn"></span> new</div>'
    + s.chapters.map(c => '<div class="srow"><div class="sname">' + esc(c.name) + '<div class="sub">' + c.known + ' known \u00b7 ' + c.learning + ' learning \u00b7 ' + c.due + ' due \u00b7 ' + c.new + ' new</div>' + statBar(c) + '</div><button data-pc="' + c.ci + '" ' + small + '>Practise</button></div>').join('')
    + '<h4>Weakest moves</h4>' + (WEAK.length ? WEAK.map((w, x) => '<div class="srow"><div class="sname"><b>' + moveLabel(w.l, w.i, w.l.mv[w.i].san) + '</b> \u00b7 wrong ' + w.misses + '\u00d7<div class="sub">after ' + pathText(w.l, w.i - 1) + '</div></div><button data-wk="' + x + '" ' + small + '>Practise</button></div>').join('')
      : '<div class="sub">No mistakes yet. Moves you get wrong in practice, or in your Lichess games, show up here.</div>');
}
function practise() { S.mode = 'practice'; $('#mode').value = 'practice'; save(); applyMode(); }
$('#stats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pc !== undefined) { practise(); $('#chap').value = b.dataset.pc; setPool(+b.dataset.pc); return; }
  const w = WEAK[+b.dataset.wk]; if (!w) return;
  practise(); $('#chap').value = '-1'; setPool(-1); setAnchor(w.l, w.i - 1); // the lines through that position
};
$('#tcol').onclick = () => { $('#tree').querySelectorAll('.tn').forEach(n => { if (n.querySelector(':scope>.tb')) { n.classList.add('col'); TC.add(n.dataset.r); n.querySelector(':scope>.tr1>.tg').textContent = '+'; } }); };
$('#texp').onclick = () => { TC.clear(); $('#tree').querySelectorAll('.tn.col').forEach(n => { n.classList.remove('col'); n.querySelector(':scope>.tr1>.tg').textContent = '−'; }); };
$('#tree').onclick = e => {
  const g = e.target.closest('.tg');
  if (g) { const n = g.closest('.tn'), c = n.classList.toggle('col'); g.textContent = c ? '+' : '−'; c ? TC.add(n.dataset.r) : TC.delete(n.dataset.r); return; }
  const c = e.target.closest('.tm,.tr'); if (!c) return;
  const sd = c.closest('.tn0').dataset.s, k = c.dataset.k, l = lines.find(l => (l.side || '') === sd && posKeys(l).includes(k)); if (!l) return;
  jumpTo(l, posKeys(l).indexOf(k));
};

/* ---------- offline / install ---------- */
// Updates: the service worker serves the app from its offline copy and installs a new version in
// the background. When that happens just after opening, switch to it right away; later, offer a
// reload instead of interrupting. Also look for a new version whenever the app comes back to the front.
const OPENED = Date.now();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadVersion = !!navigator.serviceWorker.controller; // not on the very first visit
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersion || reloading) return;
    if (Date.now() - OPENED < 15000) { reloading = true; location.reload(); return; }
    note('A new version of the app is ready. <button id="appreload" class="p" style="padding:3px 12px;min-height:0;font-size:13px">Reload</button>');
    $('#appver').textContent = 'A new version is ready: reload the app to use it.';
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // which version is running (shown on the Repertoires screen)
  navigator.serviceWorker.ready.then(() => {
    const c = navigator.serviceWorker.controller; if (!c) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = e => { if (!$('#appver').textContent) $('#appver').textContent = 'App version ' + e.data; };
    c.postMessage('version', [ch.port2]);
  }).catch(() => {});
}

/* ---------- practice: the app plays the opponent, you play your own moves ---------- */
const PR = { wait: false, miss: 0, right: 0, wrong: 0, t: null };
function practicing() { return S.mode === 'practice' && !peek && !(QZ && QZ.on); }
const myPly = (L, i) => isWhitePly(L, i) === (L.side !== 'b');
const prMsg = t => { $('#prm').textContent = t; };
function prScore() { $('#prs').textContent = PR.right + ' right' + (PR.wrong ? ' · ' + PR.wrong + ' to work on' : ''); }
function edgesChanged() { clearTimeout(et); et = setTimeout(saveEdges, 500); }
function applyMode() {
  if (S.mode !== 'practice') peek = null;
  const on = S.mode === 'practice' && !peek;
  document.body.classList.toggle('practice', on); document.body.classList.toggle('peek', !!peek);
  $('#pr').classList.toggle('hide', S.mode !== 'practice');
  $('#prpeek').textContent = peek ? '\u25b6 Back to practice' : '\ud83d\udd0d Look around';
  if (peek) $('#prshow').classList.add('hide');
  if (on) {
    if (playing) setPlay(false);
    if (TAB !== 'moves') setTab('moves');
    prScore();
    const panel = $('#player > div:last-child'); // on phones: bring the practice card into view
    if (panel && panel.scrollHeight > panel.clientHeight + 1) panel.scrollTop = 0;
  } else { clearTimeout(PR.t); PR.wait = false; }
}
// Next step in the current line: play the opponent's move, wait for yours, or finish the line.
function prStep() {
  clearTimeout(PR.t); PR.wait = false;
  if (!practicing() || !cur) return;
  $('#prshow').classList.add('hide'); $('#prall').classList.toggle('hide', !anchor);
  const i = mi + 1;
  if (i > cur.n) {
    prMsg('✓ Line complete' + (cur.bad ? ' (the PGN line stops here)' : '') + '. Next line…');
    PR.t = setTimeout(() => { if (!nextLine(true)) prMsg('✓ Nothing due right now. Come back later, or pick another chapter.'); }, Math.max(1200, S.pau * 1000));
    return;
  }
  if (!myPly(cur, i)) { // the opponent's move
    prMsg('…');
    PR.t = setTimeout(() => { mi = i; recordReview(edges, edgeKeys(cur)[mi]); edgesChanged(); show(true); prStep(); }, mi ? 600 : 900);
    return;
  }
  PR.wait = true; PR.miss = 0;
  $('#prshow').classList.remove('hide');
  prMsg('Your move' + (mi ? ' after ' + moveLabel(cur, mi, cur.mv[mi].san) : '') + '.');
}
function prRight(L, i) {
  if (!PR.miss) { recordReview(edges, edgeKeys(L)[i]); edgesChanged(); PR.right++; prScore(); }
}
function prWrong() {
  if (!PR.miss) { recordMistake(edges, edgeKeys(cur)[mi + 1]); edgesChanged(); PR.wrong++; prScore(); }
  PR.miss++;
}
// The move you made (cands: the legal moves from the square you moved from to the square you chose).
function prMove(cands) {
  clearSel();
  const i = mi + 1, sans = cands.map(m => m.san);
  if (sans.includes(cur.mv[i].san)) { prRight(cur, i); mi = i; show(); fx(cur.mv[mi]); prStep(); return true; }
  // another move your repertoire has here: carry on in that line
  const K = posKeys(cur)[mi];
  for (const src of [pool, base()]) for (const l of src) {
    if (l === cur || l.side !== cur.side) continue;
    const j = posKeys(l).indexOf(K);
    if (j >= 0 && j < l.n && sans.includes(l.mv[j + 1].san)) { prRight(l, j + 1); jumpTo(l, j + 1); fx(l.mv[j + 1]); return true; }
  }
  prWrong();
  prMsg('✗ ' + cands[0].san + ' isn’t your move here. Try again' + (PR.miss > 1 ? ', or tap Show move.' : '.'));
  return true;
}
$('#prshow').onclick = () => {
  if (!PR.wait) return;
  const m = cur.mv[mi + 1];
  prWrong();
  drawArrows('G' + m.from + m.to); prMsg('Play ' + m.san + ' to go on.');
};
$('#prskip').onclick = () => { clearTimeout(PR.t); if (peek) { peek = null; applyMode(); } nextLine(); };
// Look around: practice pauses and everything from view mode is there (tree, book, explore, engine, Lichess);
// Back to practice picks the line up where you left it.
$('#prpeek').onclick = () => {
  if (!cur) return;
  if (!peek) {
    clearTimeout(PR.t); PR.wait = false;
    peek = { L: cur, mi };
    applyMode(); prMsg('Practice paused: look around as much as you like.');
    drawMoves(); show();
  } else {
    const back = peek; peek = null; applyMode();
    jumpTo(back.L, back.mi);
  }
};
$('#prall').onclick = () => { clearTimeout(PR.t); setPool(baseCi); };
applyMode();

/* ---------- sync between devices (Firebase; see sync.js) ---------- */
// What each synced document holds on this device, and how to take one over from another device.
function syncRead(k) {
  if (k === 'pgn-w' || k === 'pgn-b') return TX[k[4]] || '';
  if (k === 'state') return { set: { ...S }, opt: { w: OPT.w, b: OPT.b }, rm: { w: RM.w, b: RM.b }, add: { w: ADD.w, b: ADD.b },
    lichess: { accs: RV.accs.map(x => x.u), af: RV.af, reviewed: capReviewed([...REV]), fed: capReviewed([...FED]) } };
  if (k === 'progress') { const at = load('rp-at', null); return { seen: [...seen], pos: [...seenPos], edges, resetAt, evals: EV, ...(at ? { at } : {}) }; }
}
let rebuildDue = false, atDue = false;
function syncWrite(k, v) {
  if (k === 'pgn-w' || k === 'pgn-b') {
    const sd = k[4]; TX[sd] = v || '';
    try { if (v) localStorage.setItem('rp-pgn-' + sd, v); else localStorage.removeItem('rp-pgn-' + sd); } catch (e) { /* full */ }
    rebuildDue = true;
  } else if (k === 'state') {
    const before = JSON.stringify([OPT.w, OPT.b, RM.w, RM.b, ADD.w, ADD.b]);
    Object.assign(S, v.set || {}); store('rp-set', S); uiSync.forEach(f => f());
    OPT.w = (v.opt || {}).w || { mainOnly: false }; OPT.b = (v.opt || {}).b || { mainOnly: false }; store('rp-pgnopt', OPT);
    RM.w = (v.rm || {}).w || []; RM.b = (v.rm || {}).b || []; store('rp-removed', RM);
    if (v.add) { ADD.w = v.add.w || []; ADD.b = v.add.b || []; store('rp-added', ADD); }
    const L = v.lichess || {}, names = L.accs || [];
    const keep = names.map(u => RV.accs.find(x => x.u.toLowerCase() === u.toLowerCase()) || { u, last: 0 });
    const lc = new Set(names.map(u => u.toLowerCase()));
    RV.games = RV.games.filter(g => lc.has(g.a)); RV.accs = keep;
    Object.assign(RV, { af: L.af || '' });
    (L.reviewed || []).forEach(k => REV.add(k)); // reviewed on any device = reviewed everywhere
    (L.fed || []).forEach(k => FED.add(k));
    rvStore(); rvRender();
    if (JSON.stringify([OPT.w, OPT.b, RM.w, RM.b, ADD.w, ADD.b]) !== before) rebuildDue = true;
  } else if (k === 'progress') {
    seen.clear(); (v.seen || []).forEach(x => seen.add(x)); store('rp-seen', [...seen]);
    seenPos.clear(); (v.pos || []).forEach(x => seenPos.add(x)); store('rp-pos', [...seenPos]);
    edges = v.edges || {}; store('rp-edges', edges);
    resetAt = v.resetAt || 0; store('rp-reset-at', resetAt);
    EV = v.evals || EV; store('rp-evals', EV);
    const at = load('rp-at', null);
    if (v.at && (!at || v.at.t > at.t)) { store('rp-at', v.at); if (!touched) atDue = true; }
    PE = null; if (cur) updProg();
  }
  clearTimeout(syncWrite.t); syncWrite.t = setTimeout(applyRebuild, 0);
}
// After repertoires or removals arrived from another device: rebuild and show them.
function applyRebuild() {
  if (atDue && !rebuildDue) { // newer place from another device, and you haven't started here yet
    atDue = false;
    if (!touched && lines.length && !$('#player').classList.contains('hide') && !(QZ && QZ.on)) { setPlay(false); resumeAt(); }
    return;
  }
  atDue = false;
  if (!rebuildDue) return;
  rebuildDue = false;
  const onPlayer = !$('#player').classList.contains('hide'), had = !!cur;
  buildAll(); impStatus(); rvRender();
  if (!lines.length) { cur = null; if (onPlayer) $('#load2').click(); $('#back').classList.add('hide'); return; }
  if (onPlayer || !had) { if (onPlayer) refreshPlayer(true); else start(undefined, undefined, true); }
  else $('#back').classList.remove('hide');
}
const SY = { fb: null, user: null, sync: null, busy: false };
const syMeta = { get: k => (load('rp-sync-meta', {}))[k] || 0, set: (k, t) => { const m = load('rp-sync-meta', {}); m[k] = t; store('rp-sync-meta', m); } };
const device = load('rp-device', '') || (() => { const d = Math.random().toString(36).slice(2, 10); store('rp-device', d); return d; })();
// local Firebase emulators for development: http://localhost:8000/?emulator
const emulator = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator');
const fbConfig = emulator ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-repertoire', appId: 'demo' } : firebaseConfig;
const syStatus = t => { $('#systat').textContent = t || ''; };
function syShow() {
  // until Firebase has loaded, trust the email remembered from the last sign-in
  const remembered = !SY.fb && fbConfig ? load('rp-sync-user', '') : '';
  const on = !!SY.user || !!remembered;
  $('#syform').classList.toggle('hide', on || !fbConfig); $('#syon').classList.toggle('hide', !on);
  $('#sywho').textContent = SY.user ? SY.user.email : remembered;
  $('#synote').textContent = !fbConfig ? 'Sync isn’t set up for this site yet (see README).'
    : on ? 'Your repertoires, settings, removed moves, Lichess accounts and progress are kept in step on every device you sign in on.'
    : 'Sign in on each device to keep repertoires, settings and progress in step. On a device that already has data, the account’s repertoires and settings replace it; progress is combined.';
}
async function syFirebase() {
  if (!SY.fb) {
    const { connectFirebase } = await import('./sync-firebase.js');
    SY.fb = await connectFirebase(fbConfig, { emulator });
    SY.fb.onUser(u => {
      SY.user = u; syShow();
      if (u) { store('rp-sync-user', u.email); syStart(); }
      else { if (SY.sync) SY.sync.stop(); SY.sync = null; syncDirty = () => {}; localStorage.removeItem('rp-sync-user'); }
    });
  }
  return SY.fb;
}
async function syStart() {
  if (SY.sync || !SY.user) return;
  SY.sync = createSync({ backend: SY.fb.backend(SY.user.uid), read: syncRead, write: syncWrite, meta: syMeta, device, status: syStatus });
  syncDirty = k => SY.sync && SY.sync.dirty(k);
  await syNow();
}
async function syNow() {
  if (!SY.sync) return;
  try { await SY.sync.syncAll(); syStatus('Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })); }
  catch (e) { syStatus(navigator.onLine === false ? 'Offline — will sync when you’re back online' : 'Sync failed: ' + (e.message || e)); }
}
async function syAuth(kind) {
  if (SY.busy) return;
  const email = $('#syemail').value.trim(), pw = $('#sypw').value;
  if (!email) { syStatus('Enter your email'); return; }
  SY.busy = true; syStatus(kind === 'forgot' ? 'Sending…' : 'Signing in…');
  try {
    const fb = await syFirebase();
    if (kind === 'up') await fb.signUp(email, pw);
    else if (kind === 'in') await fb.signIn(email, pw);
    else { await fb.resetPassword(email); syStatus('Password reset email sent to ' + email); return; }
    $('#sypw').value = '';
  } catch (e) { const { authMessage } = await import('./sync-firebase.js'); syStatus(authMessage(e)); }
  finally { SY.busy = false; }
}
$('#syin').onclick = () => syAuth('in'); $('#syup').onclick = () => syAuth('up'); $('#syforgot').onclick = () => syAuth('forgot');
$('#sypw').addEventListener('keydown', e => { if (e.key === 'Enter') syAuth('in'); });
$('#synow').onclick = syNow;
$('#syoff').onclick = async () => {
  if (SY.sync) { await SY.sync.flush(); SY.sync.stop(); SY.sync = null; }
  syncDirty = () => {}; store('rp-sync-meta', {}); localStorage.removeItem('rp-sync-user');
  if (SY.fb) await SY.fb.signOut();
  syStatus('Signed out. This device keeps its data.');
};
document.addEventListener('visibilitychange', () => {
  if (!SY.sync) return;
  if (document.visibilityState === 'hidden') SY.sync.flush(); else syNow();
});
addEventListener('online', () => { if (SY.sync) syNow(); });
syShow();
// Signed in before on this device: reconnect in the background (the app works without it).
if (fbConfig && load('rp-sync-user', '')) { syStatus('Connecting…'); syFirebase().catch(() => syStatus('Offline — will sync when you’re back online')); }

try { if (TX.w || TX.b) start(undefined, undefined, true); else impStatus(); } catch (e) { console.error(e); }
rvFetch(true);
