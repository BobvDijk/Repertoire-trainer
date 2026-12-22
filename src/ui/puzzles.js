// Train: puzzles from your games. The position before one of your mistakes; find a better move.
// The engine's move counts, and so does another move Stockfish finds about as good.
import { $, esc, saveCards } from './dom.js';
import { A } from './state.js';
import { RV } from './games.js';
import { drawBoard, drawArrows, show } from './player.js';
import { PR, prStep } from './practice.js';
import { clearSel } from './board.js';
import { puzzlesFrom, verdict } from '../puzzles.js';
import { summary, dueList, recordRight, recordWrong } from '../cards.js';
import { analyse, gameOverText } from '../engine.js';
import { toWhite } from '../analysis.js';
import { evalText } from './mistakes.js';
import { Chess } from '../../vendor/chess.mjs';
import { measure } from './timing.js';
import { lichessLink, addLineButton } from './record.js';
import { removeButton } from './remove.js';

export const CHECK_MS = 1000; // Stockfish's thinking time for a move that isn't the known best one
const SIGN = { blunder: '??', mistake: '?' };
const small = 'style="padding:4px 12px;min-height:0"';
const moveNo = (ply, san) => Math.floor(ply / 2) + 1 + (ply % 2 ? '…' : '.') + san;
const dateText = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
let P = null; // the puzzle on the board: {p, queue, n, miss, done, busy}

// The puzzles in your stored games, worked out again only when the games or their evaluations change.
let memo = { k: '', ps: [] };
function all() {
  const gs = RV.games, k = gs.length + ':' + gs.reduce((n, g) => n + (g.ev ? g.ev.length : 0), 0) + ':' + (gs[0] ? gs[0].id : '');
  if (k !== memo.k) memo = { k, ps: puzzlesFrom(gs) };
  return memo.ps;
}
/** Puzzle counts for Train: {all, due, new, ...}. */
export const puzzleCounts = () => summary(A.cards, all().map(p => p.id));

/** The Train card's puzzle part. */
export function puzzleHtml() {
  if (P && A.puzzle !== P) P = null; // the board went back to the line meanwhile
  return '<div id="pz"' + (P ? ' class="on"' : '') + '>' + puzzleInner() + '</div>';
}
function puzzleInner() {
  if (P) return '<div class="row"><b>Puzzle ' + P.n + '</b><span class="sub">' + (P.queue.length ? P.queue.length + ' more due' : 'last one due') + '</span></div>'
    + '<div id="pzm" style="margin:8px 0">' + (P.msg || '') + '</div><div class="row">'
    + '<button id="pzshow"' + (P.done ? ' class="hide"' : '') + '>Show solution</button>'
    + '<button id="pznext" class="p' + (P.done ? '' : ' hide') + '">Next puzzle</button>'
    + '<a id="pzgame" href="https://lichess.org/' + esc(P.p.g.id) + '/' + (P.p.g.c === 'w' ? 'white' : 'black') + '#' + P.p.m.ply + '" target="_blank" rel="noopener">Game on Lichess</a>'
    + lichessLink() + addLineButton() + removeButton() + '<button id="pzstop">Stop</button></div>';
  const s = puzzleCounts();
  if (!s.all) return '<div class="sub" style="margin-top:8px">Puzzles from your games: none yet. They come from your mistakes and blunders in analysed games (Games section).</div>';
  return '<div class="secr"><div><b>Puzzles from your games</b><div class="sub">' + (s.due + s.new) + ' due of ' + s.all + '</div></div>'
    + '<button id="pzgo" ' + small + (s.due + s.new ? '' : ' disabled') + '>Solve</button></div>';
}

function queue() {
  const ps = all(), by = new Map(ps.map(p => [p.id, p]));
  return dueList(A.cards, ps.map(p => p.id)).map(id => by.get(id));
}
function msg(h) { if (P) P.msg = h; const m = $('#pzm'); if (m) m.innerHTML = h; }
function render() { const t = $('#train'), old = $('#pz'); if (old) old.outerHTML = puzzleHtml(); else if (t) t.insertAdjacentHTML('beforeend', puzzleHtml()); }

export function startPuzzles() {
  const q = queue(); if (!q.length) return;
  clearTimeout(PR.t); PR.wait = false; // practice pauses
  P = { queue: q, n: 0 }; nextPuzzle();
}
function putPuzzle() {
  A.puzzle = P; A.preview = P; document.body.classList.add('puzzle');
  const { g, m } = P.p, sans = g.m.split(' ');
  let last = null; // the opponent's move before
  try { const b = new Chess(); for (let i = 0; i < m.ply; i++) last = b.move(sans[i]); } catch (e) { last = null; }
  A.flip = g.c === 'b'; drawBoard(m.fen, last); drawArrows('');
}
/** Put a puzzle back on the board (the repertoire was rebuilt meanwhile). */
export function resumePuzzle(p) {
  clearTimeout(PR.t); PR.wait = false;
  P = p; putPuzzle(); render();
}
function nextPuzzle() {
  if (!P.queue.length) { stopPuzzles(); return; }
  P.p = P.queue.shift(); P.n++; P.miss = 0; P.done = false; P.busy = false; P.t0 = Date.now();
  putPuzzle();
  const { g, m } = P.p;
  render();
  msg('You’re ' + (g.c === 'w' ? 'White' : 'Black') + (g.op ? ' · ' + esc(g.op) : '') + ' · ' + dateText(g.t) + '.<br>In the game you played <b>' + moveNo(m.ply, m.san) + SIGN[m.kind] + '</b> here ('
    + evalText(m.before, g.c) + ' → ' + evalText(m.after, g.c) + '). Find a better move.');
}
/** Stop solving: back to practising your repertoire. */
export function stopPuzzles() {
  P = null; A.puzzle = null; document.body.classList.remove('puzzle');
  if (A.cur) { show(); prStep(); } else A.preview = false;
  render();
}
function saveSoon() { clearTimeout(A.et); A.et = setTimeout(saveCards, 500); }
function finish(right, h, mv) {
  const { m } = P.p, b = new Chess(m.fen);
  let best = null; try { best = b.move(m.best); } catch (e) { /* not legal */ }
  if (!P.miss) { (right ? recordRight : recordWrong)(A.cards, P.p.id); saveSoon(); }
  P.done = true; measure('puzzle', Date.now() - P.t0);
  drawArrows((mv && mv.san !== m.best ? 'R' + mv.from + mv.to + ',' : '') + (best ? 'G' + best.from + best.to : ''));
  render(); msg(h);
}
function miss(h) {
  if (!P.miss) { recordWrong(A.cards, P.p.id); saveSoon(); }
  P.miss++; msg(h + ' Try again' + (P.miss > 1 ? ', or tap Show solution.' : '.'));
}
/** A move on the board while a puzzle is shown (cands: the legal moves from-to). */
export async function puzzleMove(cands) {
  clearSel();
  if (!P || A.puzzle !== P || P.done || P.busy) return true;
  const mv = cands.find(c => c.promotion === 'q') || cands[0], p = P.p, { g, m } = p;
  let v = verdict(p, mv.san);
  if (v === 'best') { finish(true, '✓ <b>' + esc(mv.san) + '</b> — that’s the engine’s move.', mv); return true; }
  if (v === 'played') { miss('✗ That’s the move you played in the game.'); return true; }
  P.busy = true; msg('Checking ' + esc(mv.san) + ' with Stockfish…');
  const c = new Chess(m.fen); c.move(mv); const fen = c.fen(), over = gameOverText(fen), end = over === 'Checkmate' ? 'mate' : over ? 'draw' : null;
  let info = null;
  for (let t = 0; !end && !info && t < 5 && P && P.p === p; t++) info = await analyse(fen, { ms: CHECK_MS });
  if (!P || P.p !== p || A.puzzle !== P) return true; // stopped meanwhile
  P.busy = false;
  if (!end && !info) { msg('Stockfish could not check ' + esc(mv.san) + '. Try again.'); return true; }
  const after = toWhite(info, m.ply + 1, end);
  v = verdict(p, mv.san, after);
  if (v === 'good') finish(true, '✓ <b>' + esc(mv.san) + '</b> works too (Stockfish: ' + evalText(after, g.c) + '). The engine’s move was <b>' + esc(m.best) + '</b>.', mv);
  else miss('✗ ' + esc(mv.san) + ' isn’t good enough (Stockfish: ' + evalText(after, g.c) + ').');
  return true;
}

$('#train').addEventListener('click', e => {
  if (e.target.closest('#pzgo')) startPuzzles();
  else if (e.target.closest('#pzstop')) stopPuzzles();
  else if (e.target.closest('#pznext')) nextPuzzle();
  else if (e.target.closest('#pzshow') && P && !P.done && !P.busy) {
    const { g, m } = P.p;
    finish(false, 'The better move was <b>' + esc(m.best) + '</b> (you played ' + esc(m.san) + ', ' + evalText(m.before, g.c) + ' → ' + evalText(m.after, g.c) + ').');
  }
});
