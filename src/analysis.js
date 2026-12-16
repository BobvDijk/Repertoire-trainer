// Game analysis: where you lost ground in a game, from engine evaluations (Lichess's own analysis, or
// Stockfish on this device). Pure functions, no DOM.
//
// Evaluations are numbers from White's side: centipawns, or a mate as ±(100000 − moves), so
// +99997 = White mates in 3 and −99998 = Black mates in 2. ev[i] is the evaluation after ply i+1.
import { Chess } from '../vendor/chess.mjs';

const MATE = 100000;
export const mateIn = n => Math.sign(n) * (MATE - Math.abs(n));
export const isMate = e => Math.abs(e) > MATE / 2;
/** Moves to mate (positive: White mates), or null. */
export const mateOf = e => isMate(e) ? Math.sign(e) * (MATE - Math.abs(e)) : null;

/** Centipawns to use for winning chances (a mate counts as a big but finite advantage, like Lichess). */
export const cpOf = e => isMate(e) ? Math.sign(e) * (21 - Math.min(10, Math.abs(mateOf(e)))) * 100 : e;
/** Winning chances from −1 (lost) to +1 (won) for an evaluation in centipawns (Lichess's formula). */
export const winChance = cp => 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;

/** Drop in winning chances (0..2) that makes a move an inaccuracy, a mistake or a blunder (as Lichess). */
export const KINDS = [['blunder', 0.3], ['mistake', 0.2], ['inaccuracy', 0.1]];
export const kindFor = drop => (KINDS.find(([, t]) => drop >= t) || [null])[0];

/** Where a position is in the game: endgame (few pieces left), opening (early, pieces still on), or middlegame. */
export function phaseOf(fen, ply) {
  const pieces = (fen.split(' ')[0].match(/[nbrqNBRQ]/g) || []).length;
  if (pieces <= 6) return 'endgame';
  return ply < 20 && pieces > 10 ? 'opening' : 'middlegame';
}

/** "Short on time": less than this many seconds left (scaled to the time control). */
export const lowTime = initial => Math.min(30, Math.max(10, 0.1 * (initial || 0)));

/**
 * The moves where you (colour g.c) lost ground in game g = {c, m: 'e4 e5 …', ev: [...], ck?: [s...],
 * tc?: [initial, increment], bs?: {ply: uci}}. Returns [{ply, san, fen, before, after, drop, kind,
 * phase, tags, best?}] in game order; tags: 'time' (short on time), 'win' (a winning position let go),
 * 'mate' (a forced mate missed). Empty without evaluations.
 */
export function gameMistakes(g, min = 'inaccuracy') {
  const ev = g.ev || [], sans = g.m.split(' '), sign = g.c === 'b' ? -1 : 1, mine = g.c === 'b' ? 1 : 0;
  if (!ev.length) return [];
  const minDrop = KINDS.find(([k]) => k === min)[1], out = [], c = new Chess();
  for (let i = 0; i < sans.length; i++) {
    const fen = c.fen();
    if (i % 2 === mine && ev[i] !== undefined && ev[i] !== null) {
      const before = i ? ev[i - 1] : 20, after = ev[i];
      if (before !== undefined && before !== null) {
        const wb = winChance(sign * cpOf(before)), wa = winChance(sign * cpOf(after)), drop = wb - wa;
        const stillMating = isMate(before) && isMate(after) && Math.sign(before) === sign && Math.sign(after) === sign;
        if (drop >= minDrop && !stillMating) {
          const tags = [];
          if (g.ck && g.ck[i] !== undefined && g.ck[i] < lowTime(g.tc && g.tc[0])) tags.push('time');
          if (wb >= 0.6 && wa < 0.3) tags.push('win');
          if (isMate(before) && Math.sign(before) === sign) tags.push('mate');
          const m = { ply: i, san: sans[i], fen, before, after, drop: Math.round(drop * 1000) / 1000, kind: kindFor(drop), phase: phaseOf(fen, i), tags };
          const best = g.bs && g.bs[i];
          if (best) m.best = uciToSan(fen, best);
          out.push(m);
        }
      }
    }
    try { c.move(sans[i]); } catch (e) { break; }
  }
  return out;
}

/** A move in UCI notation ("e2e4", "e7e8q") as SAN in the position fen, or null if it isn't legal. */
export function uciToSan(fen, uci) {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch (e) { return null; }
}

/** Counts per kind and phase, and the winning chances lost per phase, over a list of mistakes. */
export function mistakeSummary(list) {
  const s = { blunder: 0, mistake: 0, inaccuracy: 0, phase: { opening: 0, middlegame: 0, endgame: 0 }, lost: { opening: 0, middlegame: 0, endgame: 0 }, time: 0 };
  for (const m of list) { s[m.kind]++; s.phase[m.phase]++; s.lost[m.phase] += m.drop; if (m.tags.includes('time')) s.time++; }
  for (const p in s.lost) s.lost[p] = Math.round(s.lost[p] * 100) / 100;
  return s;
}

/**
 * Lichess's per-ply analysis ([{eval}|{mate}, best?, judgment?…]) as compact evaluations and the
 * engine's best moves where Lichess judged a move: {ev, bs}.
 */
export function fromLichessAnalysis(analysis) {
  const ev = [], bs = {};
  (analysis || []).forEach((a, i) => {
    ev.push(a.mate !== undefined ? mateIn(a.mate) : a.eval !== undefined ? a.eval : null);
    if (a.best) bs[i] = a.best;
  });
  while (ev.length && ev[ev.length - 1] === null) ev.pop();
  return { ev, bs };
}

/**
 * An engine result for the position after `ply` plies ({kind: 'cp'|'mate', value} from the side to
 * move) as an evaluation from White's side. A finished game: pass over = 'mate' | 'draw'.
 */
export function toWhite(info, ply, over) {
  const white = ply % 2 === 0; // White to move after an even number of plies
  if (over === 'mate') return white ? -MATE : MATE; // the side to move is mated
  if (over === 'draw') return 0;
  const v = white ? info.value : -info.value;
  return info.kind === 'mate' ? mateIn(v || (white ? -1 : 1)) : v;
}

/** The positions of a game (start, then after each move), for analysing it. */
export function gamePositions(m) {
  const c = new Chess(), out = [c.fen()];
  for (const san of m.split(' ')) { try { c.move(san); } catch (e) { break; } out.push(c.fen()); }
  return out;
}

/** An opening's family: "Sicilian Defense: Najdorf Variation" -> "Sicilian Defense". */
export const openingFamily = name => (name || '').split(/[:,]/)[0].trim() || 'Unknown opening';

/**
 * Where you lose points, over analysed games: the expected score your mistakes (inaccuracies and
 * worse) cost per game, by phase, opening, speed, and how much of it came when short on time.
 * Rows: {key, games, mistakes, lost (points per game)}, the biggest losses first.
 */
export function lossBreakdown(games) {
  const done = games.filter(g => g.ev && g.ev.length), N = done.length;
  const rows = () => new Map(), add = (map, key, ms) => {
    const r = map.get(key) || { key, games: 0, mistakes: 0, sum: 0 }; map.set(key, r);
    r.games++; r.mistakes += ms.filter(m => m.kind !== 'inaccuracy').length; r.sum += ms.reduce((s, m) => s + m.drop / 2, 0);
  };
  const phase = { opening: { key: 'opening', games: N, mistakes: 0, sum: 0 }, middlegame: { key: 'middlegame', games: N, mistakes: 0, sum: 0 }, endgame: { key: 'endgame', games: N, mistakes: 0, sum: 0 } };
  const opening = rows(), speed = rows(), clock = { key: 'short on time', games: N, mistakes: 0, sum: 0 };
  let total = 0;
  for (const g of done) {
    const ms = gameMistakes(g, 'inaccuracy');
    for (const m of ms) {
      const p = phase[m.phase]; p.sum += m.drop / 2; if (m.kind !== 'inaccuracy') p.mistakes++;
      if (m.tags.includes('time')) { clock.sum += m.drop / 2; if (m.kind !== 'inaccuracy') clock.mistakes++; }
      total += m.drop / 2;
    }
    add(opening, openingFamily(g.op), ms);
    add(speed, g.sp || 'unknown', ms);
  }
  const fin = r => ({ key: r.key, games: r.games, mistakes: r.mistakes, lost: r.games ? Math.round(100 * r.sum / r.games) / 100 : 0 });
  const sorted = m => [...m.values()].map(fin).sort((a, b) => b.lost - a.lost || b.games - a.games);
  return { games: N, lost: N ? Math.round(100 * total / N) / 100 : 0, phase: Object.values(phase).map(fin), opening: sorted(opening), speed: sorted(speed), time: fin(clock) };
}
