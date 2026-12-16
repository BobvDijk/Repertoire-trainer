// Play a position out against Stockfish at a strength you pick (Middlegames tab): you play your
// repertoire's side, the engine the other. Take back a move, or stop to go back to your line.
import { $, S, esc, note, save } from './dom.js';
import { A } from './state.js';
import { drawBoard, drawArrows, show } from './player.js';
import { clearSel } from './board.js';
import { analyse, gameOverText, MIN_ELO } from '../engine.js';
import { lichessAnalysisUrl } from '../review.js';
import { Chess } from '../../vendor/chess.mjs';

export const ELOS = [1350, 1500, 1700, 1900, 2100, 2400, 2800];
const MOVE_MS = 700;
const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
let P = null; // {g: Chess, me: 'w'|'b', busy, start}

const elo = () => ELOS.includes(+S.poElo) ? +S.poElo : 1500;
/** The position on the board while playing out. */
export const playFen = () => P && P.g.fen();

/** Start playing out the position on the board. */
export function startPlayout() {
  if (!A.cur) return;
  if (A.playing) { A.playing = false; clearTimeout(A.timer); }
  P = { g: new Chess(A.cur.pos[A.mi]), me: A.cur.side === 'b' ? 'b' : 'w', start: A.cur.pos[A.mi] };
  A.play = P; A.preview = P; A.flip = P.me === 'b'; document.body.classList.add('playout');
  draw(); if (P.g.turn() !== P.me) reply();
}
function over() {
  const g = P.g, t = gameOverText(g.fen());
  if (t) return t;
  if (g.isThreefoldRepetition()) return 'Draw (repetition)';
  if (g.isDraw()) return 'Draw';
  return '';
}
function draw(lastMove) {
  drawBoard(P.g.fen(), lastMove || null); drawArrows('');
  const end = over(), n = Math.ceil(P.g.history().length / 2);
  const turn = end ? '<b>' + esc(end) + '</b>' : P.busy ? 'Stockfish is thinking…' : 'Your move';
  note('♟ Playing it out vs Stockfish <select id="poelo" ' + small + '>' + ELOS.map(e => '<option value="' + e + '"' + (e === elo() ? ' selected' : '') + '>' + e + '</option>').join('') + '</select>'
    + ' · ' + turn + (n ? ' · ' + n + ' move' + (n === 1 ? '' : 's') : '')
    + '<div class="row" style="margin-top:6px"><button id="poback" ' + small + (P.g.history().length ? '' : ' disabled') + '>Take back</button>'
    + '<a href="' + esc(lichessAnalysisUrl(P.g.fen(), P.me)) + '" target="_blank" rel="noopener">Analyse on Lichess</a>'
    + '<button id="postop" ' + small + '>Stop</button></div>');
}
async function reply() {
  const p = P; P.busy = true; draw(last(P));
  let info = null;
  for (let t = 0; !info && t < 5 && A.play === p; t++) info = await analyse(p.g.fen(), { ms: MOVE_MS, elo: Math.max(MIN_ELO, elo()) });
  if (A.play !== p) return; // stopped meanwhile
  p.busy = false;
  if (info && info.best) { try { p.g.move({ from: info.best.slice(0, 2), to: info.best.slice(2, 4), promotion: info.best[4] }); } catch (e) { /* engine move not legal: shouldn't happen */ } }
  draw(last(p));
}
const last = p => { const h = p.g.history({ verbose: true }); return h[h.length - 1] || null; };
/** Your move on the board while playing out. */
export function playMove(cands) {
  clearSel();
  if (!P || A.play !== P || P.busy || over() || P.g.turn() !== P.me) return true;
  const m = cands.find(c => c.promotion === 'q') || cands[0];
  P.g.move(m.san); draw(last(P));
  if (!over()) reply();
  return true;
}
export function stopPlayout() { P = null; A.play = null; document.body.classList.remove('playout'); if (A.cur) show(); }
document.addEventListener('click', e => {
  if (e.target.closest('#pogo')) startPlayout();
  if (!P || A.play !== P) return;
  if (e.target.closest('#postop')) stopPlayout();
  else if (e.target.closest('#poback') && !P.busy) {
    P.g.undo(); if (P.g.turn() !== P.me && P.g.history().length) P.g.undo();
    draw(last(P)); if (P.g.turn() !== P.me) reply(); // back at the start with the engine to move
  }
});
document.addEventListener('change', e => { if (e.target.id === 'poelo') { S.poElo = +e.target.value; save(); } });
