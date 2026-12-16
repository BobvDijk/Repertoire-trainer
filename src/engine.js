// Stockfish 19 (lite, single-threaded WebAssembly) in a Web Worker, spoken to over UCI.
// The engine is only downloaded and started the first time an evaluation is asked for.
import { Chess } from '../vendor/chess.mjs';

const ENGINE_URL = new URL('../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url).href;

/** "info depth 18 ... score cp 34 ... pv e2e4 e7e5" -> {depth, kind: 'cp'|'mate', value, pv: [uci]} */
export function parseInfo(line) {
  const m = /^info\b.*?\bdepth (\d+)\b.*?\bscore (cp|mate) (-?\d+)( (?:lower|upper)bound)?.*?\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s*)+)$/.exec(line.trim());
  if (!m || m[4]) return null; // bounds are only intermediate guesses
  return { depth: +m[1], kind: m[2], value: +m[3], pv: m[5].trim().split(/\s+/) };
}

/** A score is from the side to move; turn it into the view of `side` ('w' | 'b'). */
export function forSide(info, fen, side) {
  const toMove = fen.split(' ')[1];
  return { ...info, value: toMove === side ? info.value : -info.value };
}

/** "+0.6", "−1.3", "0.0", "#3" (you mate in 3), "#-2" (you get mated in 2). */
export function scoreText({ kind, value }) {
  if (kind === 'mate') return value >= 0 ? '#' + value : '#-' + -value;
  const v = value / 100;
  return (v > 0.04 ? '+' : v < -0.04 ? '−' : '') + Math.abs(v).toFixed(1);
}

/** The engine's line in SAN with move numbers: "8.Re1 h6 9.Bh4". */
export function pvSan(fen, uci, max = 6) {
  const ch = new Chess(fen), out = [];
  let num = parseInt(fen.split(' ')[5]) || 1, white = ch.turn() === 'w';
  for (const u of uci.slice(0, max)) {
    let m;
    try { m = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch (e) { break; }
    out.push(white ? num + '.' + m.san : (out.length ? '' : num + '…') + m.san);
    if (!white) num++;
    white = !white;
  }
  return out.join(' ');
}

/** Checkmate / stalemate / draw text for a finished position, or '' if the game goes on. */
export function gameOverText(fen) {
  const ch = new Chess(fen);
  if (ch.isCheckmate()) return 'Checkmate';
  if (ch.isStalemate()) return 'Stalemate';
  if (ch.isInsufficientMaterial()) return 'Draw (insufficient material)';
  return '';
}

let W = null, started = null, listener = null, searching = false, job = 0, chain = Promise.resolve(), curElo = 0;
/** Playing strength Stockfish can be limited to (UCI_Elo). */
export const MIN_ELO = 1320, MAX_ELO = 3190;
const send = c => W.postMessage(c);

function start() {
  W = new Worker(ENGINE_URL); curElo = 0;
  W.onmessage = e => { if (listener) listener(String(e.data)); };
  started = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('the engine did not start')), 30000);
    W.onerror = ev => { clearTimeout(t); reject(new Error(ev.message || 'the engine could not be loaded')); };
    listener = s => { if (s === 'uciok') { clearTimeout(t); listener = null; resolve(); } };
    send('uci');
  });
  started.catch(() => { W = null; }); // try again next time
  return started;
}

/** Stop the current search (its result is dropped). */
export function stopEngine() {
  job++;
  if (W && searching) send('stop');
}

/**
 * Evaluate a position for `ms` milliseconds. onInfo(info) gets each deeper result while it thinks.
 * Resolves with the last full result plus `best` (the move it would play), or null if a newer
 * request or stopEngine() came first. elo: play at that strength (the evaluation stays full strength).
 */
export function analyse(fen, { ms = 2000, onInfo, elo = 0 } = {}) {
  const id = ++job;
  if (W && searching) send('stop'); // end the previous search; its bestmove comes before ours starts
  chain = chain.then(async () => {
    if (id !== job) return null;
    await (W ? started : start());
    if (id !== job) return null;
    if (elo !== curElo) {
      send('setoption name UCI_LimitStrength value ' + (elo ? 'true' : 'false'));
      if (elo) send('setoption name UCI_Elo value ' + Math.max(MIN_ELO, Math.min(MAX_ELO, elo)));
      curElo = elo;
    }
    searching = true;
    let last = null, best = null;
    const done = new Promise(res => {
      listener = s => {
        if (s.startsWith('info')) { const i = parseInfo(s); if (i) { last = i; if (id === job && onInfo) onInfo(i); } }
        else if (s.startsWith('bestmove')) { listener = null; const b = s.split(/\s+/)[1]; best = b && b !== '(none)' ? b : null; res(); }
      };
    });
    send('position fen ' + fen); send('go movetime ' + ms);
    await done;
    searching = false;
    return id !== job ? null : last ? { ...last, best } : best ? { best } : null;
  });
  const result = chain;
  chain = chain.catch(() => null);
  return result;
}
