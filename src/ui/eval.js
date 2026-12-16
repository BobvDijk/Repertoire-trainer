// Stockfish evaluation of the position on the board (saved per position).
import { $, S, load, note, store } from './dom.js';
import { A } from './state.js';
import { analyse, forSide, gameOverText, pvSan, scoreText } from '../engine.js';
import { posKeys } from '../position.js';
import { practicing } from './practice.js';

/* ---------- engine evaluation (Stockfish) ---------- */
export const EVAL_MS = 2000; // thinking time per position; autoplay waits this long at the end of a line
// Evaluate the position on the board and show it in the note under the controls, from your side.
// Saved evaluations per position (posKey -> {k: 'cp'|'mate', v, d: depth, pv: [uci]}, score from the
// side to move). The repertoire rarely changes, so a position is only calculated once; they sync
// with progress (the deeper evaluation wins).
A.EV = load('rp-evals', {});
const saveEV = () => { store('rp-evals', A.EV); A.syncDirty('evals'); if (!load('rp-evals-split', false)) A.syncDirty('progress'); };
export const savedEval = (L, i) => A.EV[posKeys(L)[i]];
// fresh: calculate again even if there is a saved evaluation (the ⚖ Evaluate button)
export function evaluate(fresh) {
  const L = A.cur, at = A.mi, fen = L.pos[at], key = posKeys(L)[at], here = () => A.cur === L && A.mi === at;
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
  const e = A.EV[key];
  if (e && !fresh) { put({ kind: e.k, value: e.v, depth: e.d, pv: e.pv }, 'saved'); return; }
  note('Stockfish is thinking…');
  analyse(fen, { ms: EVAL_MS, onInfo: i => put(i, 'thinking…') })
    .then(i => {
      if (i && (!A.EV[key] || i.depth >= A.EV[key].d)) { A.EV[key] = { k: i.kind, v: i.value, d: i.depth, pv: i.pv.slice(0, 8) }; saveEV(); }
      put(i, '');
    })
    .catch(e => { if (here()) note('Stockfish could not run: ' + e.message + '.'); });
}
// ⚖ Evaluate: the saved evaluation if there is one (with ↻ Recalculate), else calculate
$('#evgo').onclick = () => { if (A.cur && !practicing()) evaluate(false); };
