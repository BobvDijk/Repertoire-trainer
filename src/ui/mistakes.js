// Games section: mistakes in your Lichess games, from the evaluations Lichess includes for games
// that were analysed there. Tap one to see the position, with your move (red) and a better one (green).
import { $, S, save, esc, note } from './dom.js';
import { A } from './state.js';
import { RV, rvStore } from './games.js';
import { drawBoard, drawArrows, show } from './player.js';
import { endgameStats } from '../endgames.js';
import { gameMistakes, mistakeSummary, lossBreakdown, mateOf, isMate, toWhite, gamePositions, winChance, cpOf } from '../analysis.js';
import { analyse, gameOverText } from '../engine.js';
import { parseLichessGames, gameKey } from '../review.js';
import { Chess } from '../../vendor/chess.mjs';
import { lichessLink, addLineButton, removeButton } from './record.js';

const SIGN = { blunder: '??', mistake: '?', inaccuracy: '?!' };
const TAG = { time: '⏱ short on time', win: 'let a win go', mate: 'missed a mate' };
const RECENT = 50; // games looked at (newest first)
const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
let shown = []; // [{g, ms}] as listed
// Analysing on this device: {stop, n, of, ply, plies} while it runs
let AN = null;
export const AN_MS = 250; // thinking time per position

/** An evaluation from your side: "+1.2", "−0.4", "#3", "#−2". */
export function evalText(e, c) {
  const s = c === 'b' ? -1 : 1;
  if (isMate(e)) { const m = mateOf(e) * s; return '#' + (m < 0 ? '−' + -m : m); }
  const v = (e * s / 100).toFixed(1);
  return (e * s > 0 ? '+' : '') + v.replace('-', '−');
}
const n = (k, one, many = one + 's') => k + ' ' + (k === 1 ? one : many);
const moveNo = (ply, san) => Math.floor(ply / 2) + 1 + (ply % 2 ? '…' : '.') + san;
const dateText = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });

export function renderMistakes() {
  const el = $('#gm'); if (!el) return;
  if (!RV.accs.length) { el.innerHTML = ''; el.classList.add('hide'); return; }
  el.classList.remove('hide');
  const min = S.gmk || 'mistake', ph = S.gmp || '';
  const recent = RV.games.filter(g => !RV.af || g.a === RV.af).slice(0, RECENT), withEv = recent.filter(g => g.ev && g.ev.length);
  shown = withEv.map(g => ({ g, ms: gameMistakes(g, min).filter(m => !ph || m.phase === ph) })).filter(x => x.ms.length);
  const all = withEv.flatMap(g => gameMistakes(g, 'inaccuracy')), s = mistakeSummary(all);
  const sel = (id, v, opts) => '<select id="' + id + '" ' + small + '>' + opts.map(([k, t]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  let h = '<h4>Mistakes in your games</h4>'
    + '<div class="sub">Lichess analysed ' + withEv.length + ' of your last ' + n(recent.length, 'game')
    + (withEv.length ? ': ' + n(s.blunder, 'blunder') + ', ' + n(s.mistake, 'mistake') + ', ' + n(s.inaccuracy, 'inaccuracy', 'inaccuracies')
      + ' (opening ' + s.phase.opening + ' · middlegame ' + s.phase.middlegame + ' · endgame ' + s.phase.endgame + (s.time ? ' · ' + s.time + ' short on time' : '') + ').' : '.')
    + ' <button id="gmup" ' + small + '>Update from Lichess</button></div>';
  const todo = recent.length - withEv.length, mineN = withEv.filter(g => g.es === 'sf').length;
  if (AN) h += '<div class="row" style="margin:6px 0"><span class="sub">Analysing game ' + AN.n + ' of ' + AN.of + (AN.plies ? ' (move ' + Math.ceil(Math.max(1, AN.ply) / 2) + ' of ' + Math.ceil(AN.plies / 2) + ')' : '') + '…</span><button id="gmstop" ' + small + '>Stop</button></div>';
  else if (todo) h += '<div class="sub" style="margin:6px 0">' + n(todo, 'game') + ' without analysis. <button id="gman" class="p" ' + small + '>Analyse on this device</button>'
    + ' <span>(Stockfish, about ' + Math.round(AN_MS * 80 / 1000) + ' s a game; or request a computer analysis on Lichess and tap Update)</span></div>';
  if (mineN) h += '<div class="sub">' + n(mineN, 'game') + ' analysed on this device.</div>';
  if (!withEv.length) { el.innerHTML = h + endHtml(); return; }
  h += lossHtml(withEv) + endHtml();
  h += '<div class="row" style="margin:6px 0">' + sel('gmk', min, [['blunder', 'Blunders'], ['mistake', 'Mistakes and blunders'], ['inaccuracy', 'Also inaccuracies']])
    + sel('gmp', ph, [['', 'Every phase'], ['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']]) + '</div>';
  h += shown.map(({ g, ms }, gi) => '<div class="gmg"><div class="sub">' + dateText(g.t) + ' · ' + (g.c === 'w' ? 'White' : 'Black') + ' · ' + ({ w: 'won', d: 'draw', l: 'lost' })[g.res]
      + (g.op ? ' · ' + esc(g.op) : '') + (g.acc !== undefined ? ' · accuracy ' + g.acc + '%' : '')
      + ' · <a href="https://lichess.org/' + esc(g.id) + '/' + (g.c === 'w' ? 'white' : 'black') + '" target="_blank" rel="noopener">game</a></div>'
    + graph(g, gi)
    + ms.map((m, mi) => '<div class="gmr k-' + m.kind + '" data-g="' + gi + '" data-m="' + mi + '"><b>' + moveNo(m.ply, m.san) + SIGN[m.kind] + '</b> <span class="sub">'
      + m.kind + ' · ' + m.phase + (m.best ? ' · better ' + esc(m.best) : '') + ' · ' + evalText(m.before, g.c) + ' → ' + evalText(m.after, g.c)
      + m.tags.map(t => ' · ' + TAG[t]).join('') + '</span></div>').join('') + '</div>').join('')
    || '<div class="sub">None for this selection — nice.</div>';
  el.innerHTML = h;
}

// Where you lose points: the expected score your mistakes cost a game, by phase, speed and opening.
let lpOpen = false;
const pts = v => v ? v.toFixed(2).replace(/^0/, '') : '0';
function lossHtml(games) {
  const r = lossBreakdown(games), max = Math.max(0.01, ...r.phase.map(x => x.lost), ...r.speed.map(x => x.lost), ...r.opening.map(x => x.lost));
  const row = (x, label) => '<div class="lprow"><span>' + esc(label || x.key) + ' <span class="sub">' + (x.games !== r.games ? n(x.games, 'game') + ' · ' : '') + n(x.mistakes, 'mistake') + '</span></span>'
    + '<b>' + pts(x.lost) + '</b><i style="width:' + Math.round(100 * x.lost / max) + '%"></i></div>';
  return '<details id="gmlp" class="lp"' + (lpOpen ? ' open' : '') + '><summary><b>Where you lose points</b> <span class="sub">' + pts(r.lost) + ' a game, from inaccuracies and worse</span></summary>'
    + '<div class="sub">Points of expected score your mistakes cost per game (1 = a whole game).</div>'
    + '<h5>By phase</h5>' + r.phase.map(x => row(x, x.key[0].toUpperCase() + x.key.slice(1))).join('') + row(r.time, '⏱ Short on time')
    + (r.speed.length > 1 ? '<h5>By speed</h5>' + r.speed.map(x => row(x, x.key[0].toUpperCase() + x.key.slice(1))).join('') : '')
    + '<h5>By opening</h5>' + r.opening.slice(0, 8).map(x => row(x)).join('') + '</details>';
}

// Endgames your games reached (the newest EG_GAMES), by type: how you scored and what mistakes cost;
// tap a game to see where the endgame started. Worked out when opened.
const EG_GAMES = 300;
const egtOpen = new Set();
let egOpen = false, egMemo = { k: '', s: null }, egShown = [];
function endStats() {
  const gs = RV.games.filter(g => !RV.af || g.a === RV.af).slice(0, EG_GAMES), k = gs.length + ':' + (gs[0] ? gs[0].id : '') + ':' + gs.reduce((n, g) => n + (g.ev ? 1 : 0), 0);
  if (egMemo.k !== k) egMemo = { k, s: endgameStats(gs), n: gs.length };
  return egMemo;
}
function endHtml() {
  let h = '<details id="gmeg" class="lp"' + (egOpen ? ' open' : '') + '><summary><b>Endgames in your games</b></summary>';
  if (!egOpen) return h + '</details>';
  const { s, n: N } = endStats(), all = s.types.reduce((a, t) => a + t.games.length, 0);
  egShown = s.types;
  h += '<div class="sub">' + all + ' of your last ' + n(N, 'game') + ' reached an endgame. Score is your points per game; lost is what your mistakes in the endgame cost per analysed game.</div>'
    + s.types.map((t, ti) => '<details class="egt" data-t="' + esc(t.type) + '"' + (egtOpen.has(t.type) ? ' open' : '') + '><summary><b>' + esc(t.type) + '</b> <span class="sub">' + n(t.games.length, 'game') + ' · score ' + Math.round(100 * t.score) + '%'
      + (t.lost !== null ? ' · lost ' + pts(t.lost) + ' a game' : '') + '</span></summary>'
      + t.games.slice(0, 20).map((x, gi) => '<div class="gmr egg" data-t="' + ti + '" data-i="' + gi + '">' + dateText(x.g.t) + ' · ' + (x.g.c === 'w' ? 'White' : 'Black') + ' · ' + ({ w: 'won', d: 'draw', l: 'lost' })[x.g.res]
        + (x.g.op ? ' · <span class="sub">' + esc(x.g.op) + '</span>' : '') + '</div>').join('') + '</details>').join('')
    + (s.byOpening.length ? '<h5>By opening</h5>' + s.byOpening.slice(0, 8).map(o => '<div class="lprow"><span>' + esc(o.opening) + ' <span class="sub">' + n(o.games, 'endgame') + '</span></span><span class="sub">'
      + o.types.slice(0, 3).map(([t, c]) => esc(t) + ' ' + c).join(' · ') + '</span></div>').join('') : '');
  return h + '</details>';
}

// The evaluation over the game from your side (up = better for you); dots mark your mistakes.
function graph(g, gi) {
  const ev = g.ev || [], N = ev.length; if (N < 2) return '';
  const s = g.c === 'b' ? -1 : 1, y = e => (50 - 46 * winChance(s * cpOf(e))).toFixed(1);
  const pts = ev.map((e, i) => (i + 1) + ',' + y(e)).join(' ');
  const dots = gameMistakes(g).map(m => '<line class="dot k-' + m.kind + '" x1="' + (m.ply + 1) + '" x2="' + (m.ply + 1) + '" y1="' + y(m.after) + '" y2="' + y(m.after) + '"/>').join('');
  return '<svg class="gmgraph" data-g="' + gi + '" viewBox="0 0 ' + (N + 1) + ' 100" preserveAspectRatio="none" aria-label="Evaluation over the game">'
    + '<line x1="0" y1="50" x2="' + (N + 1) + '" y2="50"/><polyline points="' + pts + '"/>' + dots + '</svg>';
}

// Look at a game on the board: the position after k moves; ◀ ▶ (and the arrow keys) step through it.
// At one of your mistakes: your move in red, a better one in green.
let PV = null; // {g, ps: positions, sans, ms: mistakes by ply, k}
function gameAt(g, k) {
  if (!PV || PV.g !== g) PV = { g, ps: gamePositions(g.m), sans: g.m.split(' '), ms: new Map(gameMistakes(g).map(m => [m.ply, m])) };
  k = Math.max(0, Math.min(PV.ps.length - 1, k)); PV.k = k;
  const fen = PV.ps[k], c = new Chess(PV.ps[Math.max(0, k - 1)]);
  let last = null; if (k > 0) { try { last = c.move(PV.sans[k - 1]); } catch (e) { /* not legal */ } }
  A.flip = g.c === 'b'; drawBoard(fen, last); A.preview = PV;
  const m = PV.ms.get(k), ev = g.ev && k > 0 ? g.ev[k - 1] : null;
  let h;
  if (m) {
    const b = new Chess(fen), mv = b.move(m.san); b.undo();
    let best = null; if (m.best) { try { best = b.move(m.best); } catch (e) { /* not legal */ } }
    drawArrows('R' + mv.from + mv.to + (best ? ',G' + best.from + best.to : ''));
    h = '<b>' + moveNo(m.ply, m.san) + SIGN[m.kind] + '</b> ' + m.kind + (m.best ? ': better was <b>' + esc(m.best) + '</b>' : '') + ' (' + evalText(m.before, g.c) + ' → ' + evalText(m.after, g.c) + ' for you).';
  } else {
    drawArrows('');
    h = k ? '<b>' + moveNo(k - 1, PV.sans[k - 1]) + '</b>' + (ev !== null && ev !== undefined ? ' · ' + evalText(ev, g.c) + ' for you' : '') : 'Start of the game';
  }
  note(h + ' <span class="sub">(◀ ▶ to step)</span> <a href="https://lichess.org/' + esc(g.id) + '/' + (g.c === 'w' ? 'white' : 'black') + '#' + k + '" target="_blank" rel="noopener">Open on Lichess</a>'
    + ' ' + lichessLink('↗ Analysis board') + ' ' + addLineButton() + (k ? ' ' + removeButton() : '')
    + ' <button id="gmback" ' + small + '>Back to your line</button>');
}
/** The game position on the board (Games), or null. */
export const gameView = () => PV && A.preview === PV ? { g: PV.g, k: PV.k, fen: PV.ps[PV.k], prev: PV.k ? PV.ps[PV.k - 1] : null, san: PV.k ? PV.sans[PV.k - 1] : null } : null;
/** Show game `g` at ply `k` on the board again (e.g. after the repertoire changed). */
export const showGame = (g, k) => gameAt(g, k);
/** ◀ ▶ while a game is on the board. Returns false when no game is shown. */
export function previewStep(d) { if (!PV || A.preview !== PV) return false; gameAt(PV.g, PV.k + d); return true; }

// Games analysed on Lichess since they were fetched: get their evaluations (one request, newest first).
async function update() {
  const b = $('#gmup'); if (b) { b.disabled = true; b.textContent = 'Updating…'; }
  const need = RV.games.slice(0, RECENT).filter(g => !(g.ev && g.ev.length));
  try {
    if (need.length) {
      const r = await fetch('https://lichess.org/api/games/export/_ids?moves=true&tags=false&clocks=true&evals=true&opening=true',
        { method: 'POST', body: need.map(g => g.id).join(','), headers: { Accept: 'application/x-ndjson' } });
      if (!r.ok) throw new Error(r.status === 429 ? 'Lichess asks to wait a minute' : 'Lichess answered ' + r.status);
      const text = await r.text(), byKey = new Map(RV.games.map(g => [gameKey(g), g]));
      for (const a of new Set(need.map(g => g.a))) for (const ng of parseLichessGames(text, a).games) {
        const old = byKey.get(gameKey(ng)); if (old) Object.assign(old, ng, { a: old.a });
      }
      rvStore();
    }
    renderMistakes();
  } catch (e) { renderMistakes(); $('#gm .sub').insertAdjacentHTML('beforeend', ' <span>Could not update: ' + esc(e.message) + '.</span>'); }
}

// Analyse the recent games Lichess hasn't, newest first, one position at a time. Only while Games is
// open: the engine is shared with ⚖ Evaluate.
async function analyseGames() {
  if (AN) return;
  const queue = RV.games.filter(g => !RV.af || g.a === RV.af).slice(0, RECENT).filter(g => !(g.ev && g.ev.length));
  AN = { stop: false, n: 0, of: queue.length, ply: 0, plies: 0 }; renderMistakes();
  try {
    for (const g of queue) {
      if (AN.stop || S.sec !== 'games') break;
      AN.n++;
      const ps = gamePositions(g.m), ev = [], bs = {};
      AN.plies = ps.length - 1;
      for (let k = 0; k < ps.length && !AN.stop && S.sec === 'games'; k++) {
        AN.ply = k; if (k % 4 === 0) renderMistakes();
        const over = gameOverText(ps[k]), end = over === 'Checkmate' ? 'mate' : over ? 'draw' : null;
        let info = null;
        for (let tries = 0; !end && !info && tries < 5 && !AN.stop; tries++) info = await analyse(ps[k], { ms: AN_MS }); // null: interrupted, try again
        if (!end && !info) break;
        if (k > 0) ev.push(toWhite(info, k, end));
        if (info && info.pv && info.pv[0] && k < ps.length - 1) bs[k] = info.pv[0];
      }
      if (ev.length !== ps.length - 1) break; // stopped halfway: keep nothing for this game
      Object.assign(g, { ev, bs, es: 'sf' }); rvStore();
    }
  } catch (e) { AN = null; renderMistakes(); $('#gm .sub').insertAdjacentHTML('beforeend', ' <span>Stockfish could not run: ' + esc(e.message) + '.</span>'); return; }
  AN = null; renderMistakes();
}
export function stopAnalysis() { if (AN) AN.stop = true; }

$('#gm').onclick = e => {
  if (e.target.closest('#gmup')) { update(); return; }
  if (e.target.closest('#gman')) { analyseGames(); return; }
  if (e.target.closest('#gmstop')) { stopAnalysis(); return; }
  const gr = e.target.closest('.gmgraph');
  if (gr) { const x = shown[+gr.dataset.g], b = gr.getBoundingClientRect(), N = x.g.ev.length + 1; gameAt(x.g, Math.round((e.clientX - b.left) / b.width * N)); return; }
  const eg = e.target.closest('.egg');
  if (eg) { const x = egShown[+eg.dataset.t].games[+eg.dataset.i]; gameAt(x.g, x.ply); return; }
  const r = e.target.closest('.gmr'); if (!r) return;
  const x = shown[+r.dataset.g]; if (x) gameAt(x.g, x.ms[+r.dataset.m].ply);
};
$('#gm').addEventListener('toggle', e => {
  if (e.target.id === 'gmlp') lpOpen = e.target.open;
  if (e.target.classList && e.target.classList.contains('egt')) e.target.open ? egtOpen.add(e.target.dataset.t) : egtOpen.delete(e.target.dataset.t);
  if (e.target.id === 'gmeg' && e.target.open !== egOpen) { egOpen = e.target.open; if (egOpen) renderMistakes(); }
}, true);
$('#gm').onchange = e => { if (e.target.id === 'gmk' || e.target.id === 'gmp') { S[e.target.id] = e.target.value; save(); renderMistakes(); } };
document.addEventListener('click', e => { if (e.target.closest('#gmback') && A.cur) show(); });
