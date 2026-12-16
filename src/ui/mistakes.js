// Games section: mistakes in your Lichess games, from the evaluations Lichess includes for games
// that were analysed there. Tap one to see the position, with your move (red) and a better one (green).
import { $, S, save, esc, note } from './dom.js';
import { A } from './state.js';
import { RV, rvStore } from './games.js';
import { drawBoard, drawArrows, show } from './player.js';
import { gameMistakes, mistakeSummary, mateOf, isMate } from '../analysis.js';
import { parseLichessGames, gameKey } from '../review.js';
import { Chess } from '../../vendor/chess.mjs';

const SIGN = { blunder: '??', mistake: '?', inaccuracy: '?!' };
const TAG = { time: '⏱ short on time', win: 'let a win go', mate: 'missed a mate' };
const RECENT = 50; // games looked at (newest first)
const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
let shown = []; // [{g, ms}] as listed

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
  if (!withEv.length) {
    h += '<div class="sub" style="margin-top:6px">Lichess includes evaluations for games that were analysed there: open a game on Lichess and choose “Request a computer analysis”, then tap Update. Analysing games on this device is coming next.</div>';
    el.innerHTML = h; return;
  }
  h += '<div class="row" style="margin:6px 0">' + sel('gmk', min, [['blunder', 'Blunders'], ['mistake', 'Mistakes and blunders'], ['inaccuracy', 'Also inaccuracies']])
    + sel('gmp', ph, [['', 'Every phase'], ['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']]) + '</div>';
  h += shown.map(({ g, ms }, gi) => '<div class="gmg"><div class="sub">' + dateText(g.t) + ' · ' + (g.c === 'w' ? 'White' : 'Black') + ' · ' + ({ w: 'won', d: 'draw', l: 'lost' })[g.res]
      + (g.op ? ' · ' + esc(g.op) : '') + (g.acc !== undefined ? ' · accuracy ' + g.acc + '%' : '')
      + ' · <a href="https://lichess.org/' + esc(g.id) + '/' + (g.c === 'w' ? 'white' : 'black') + '" target="_blank" rel="noopener">game</a></div>'
    + ms.map((m, mi) => '<div class="gmr k-' + m.kind + '" data-g="' + gi + '" data-m="' + mi + '"><b>' + moveNo(m.ply, m.san) + SIGN[m.kind] + '</b> <span class="sub">'
      + m.kind + ' · ' + m.phase + (m.best ? ' · better ' + esc(m.best) : '') + ' · ' + evalText(m.before, g.c) + ' → ' + evalText(m.after, g.c)
      + m.tags.map(t => ' · ' + TAG[t]).join('') + '</span></div>').join('') + '</div>').join('')
    || '<div class="sub">None for this selection — nice.</div>';
  el.innerHTML = h;
}

// Show a mistake on the board: the position before your move, your move in red, a better one in green.
function preview(g, m) {
  const c = new Chess(m.fen), mv = c.move(m.san); c.undo();
  let best = null; if (m.best) { best = c.move(m.best); c.undo(); }
  A.flip = g.c === 'b'; drawBoard(m.fen, null); A.preview = true;
  drawArrows('R' + mv.from + mv.to + (best ? ',G' + best.from + best.to : ''));
  note('<b>' + moveNo(m.ply, m.san) + SIGN[m.kind] + '</b> ' + m.kind + (m.best ? ': better was <b>' + esc(m.best) + '</b>' : '') + ' (' + evalText(m.before, g.c) + ' → ' + evalText(m.after, g.c) + ' for you). '
    + '<a href="https://lichess.org/' + esc(g.id) + '/' + (g.c === 'w' ? 'white' : 'black') + '#' + m.ply + '" target="_blank" rel="noopener">Open on Lichess</a>'
    + ' <button id="gmback" ' + small + '>Back to your line</button>');
}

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

$('#gm').onclick = e => {
  if (e.target.closest('#gmup')) { update(); return; }
  const r = e.target.closest('.gmr'); if (!r) return;
  const x = shown[+r.dataset.g]; if (x) preview(x.g, x.ms[+r.dataset.m]);
};
$('#gm').onchange = e => { if (e.target.id === 'gmk' || e.target.id === 'gmp') { S[e.target.id] = e.target.value; save(); renderMistakes(); } };
document.addEventListener('click', e => { if (e.target.closest('#gmback') && A.cur) show(); });
