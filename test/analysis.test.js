import { test } from 'node:test';
import assert from 'node:assert/strict';
import { winChance, cpOf, mateIn, mateOf, isMate, kindFor, phaseOf, lowTime, gameMistakes, uciToSan, mistakeSummary, fromLichessAnalysis } from '../src/analysis.js';
import { parseLichessGames, mergeGames, trimDetail } from '../src/review.js';

test('winning chances and mates', () => {
  assert.equal(winChance(0), 0);
  assert.ok(Math.abs(winChance(300) - 0.5023) < 0.001);
  assert.ok(winChance(-300) < -0.5);
  assert.equal(mateOf(mateIn(3)), 3); assert.equal(mateOf(mateIn(-2)), -2); assert.equal(mateOf(150), null);
  assert.ok(isMate(mateIn(1)) && !isMate(2500));
  assert.equal(cpOf(mateIn(1)), 2000); assert.equal(cpOf(mateIn(-15)), -1100); assert.equal(cpOf(-40), -40);
});

test('kind by drop in winning chances (as Lichess)', () => {
  assert.equal(kindFor(0.05), null); assert.equal(kindFor(0.1), 'inaccuracy');
  assert.equal(kindFor(0.25), 'mistake'); assert.equal(kindFor(0.6), 'blunder');
});

test('phase: opening, middlegame, endgame', () => {
  assert.equal(phaseOf('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 1), 'opening');
  assert.equal(phaseOf('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 30), 'middlegame');
  assert.equal(phaseOf('4k3/pp3r2/8/8/8/8/PP2R3/4K1B1 w - - 0 40', 70), 'endgame');
  assert.equal(lowTime(60), 10); assert.equal(lowTime(180), 18); assert.equal(lowTime(900), 30);
});

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4? 4.Nxe5? Qg5 5.Nxf7?? Qxg2 6.Rf1 Qxe4+ 7.Be2 Nf3#
const SANS = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#';
const EV = [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, mateIn(-1), mateIn(-1), mateIn(-1)];

test('your mistakes in a game, with tags; nothing without evaluations', () => {
  const g = { c: 'w', m: SANS, ev: EV, ck: [60, 60, 59, 58, 57, 55, 40, 30, 8, 10, 8, 6, 5, 4], tc: [60, 0], bs: { 6: 'f3d4', 8: 'h1f1' } };
  const ms = gameMistakes(g);
  // (Rf1 and Be2 come after the game was already lost: no further drop)
  assert.deepEqual(ms.map(m => [m.ply, m.san, m.kind]), [[6, 'Nxe5', 'mistake'], [8, 'Nxf7', 'blunder']]);
  assert.equal(ms[0].best, 'Nxd4');
  assert.equal(ms[0].phase, 'opening');
  assert.deepEqual(ms[0].tags, []);
  assert.deepEqual(ms[1].tags, ['time']);
  assert.equal(ms[1].fen.split(' ')[1], 'w', 'the position before your move');
  assert.deepEqual(gameMistakes({ ...g, c: 'b' }).map(m => [m.san, m.kind]), [['Nd4', 'inaccuracy'], ['Qg5', 'inaccuracy']]);
  assert.deepEqual(gameMistakes({ c: 'w', m: SANS }), []);
  assert.deepEqual(gameMistakes(g, 'blunder').map(m => m.san), ['Nxf7']);
});

test('a winning position let go, and a missed mate; still mating is fine', () => {
  const g = { c: 'w', m: 'e4 e5 Nf3 Nc6', ev: [400, 400, -50, -50] };
  assert.deepEqual(gameMistakes(g)[0].tags, ['win']);
  const m = { c: 'w', m: 'e4 e5 Nf3 Nc6', ev: [mateIn(3), mateIn(2), 100, 100] };
  assert.deepEqual(gameMistakes(m).map(x => x.tags), [['win', 'mate']]);
  const ok = { c: 'w', m: 'e4 e5 Nf3 Nc6', ev: [mateIn(3), mateIn(2), mateIn(4), mateIn(3)] };
  assert.deepEqual(gameMistakes(ok), []);
});

test('UCI to SAN, summary, Lichess analysis', () => {
  assert.equal(uciToSan('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3'), 'Nf3');
  assert.equal(uciToSan('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e5'), null);
  const s = mistakeSummary(gameMistakes({ c: 'w', m: SANS, ev: EV }));
  assert.equal(s.blunder, 1); assert.equal(s.mistake, 1); assert.equal(s.phase.opening, 2);
  assert.deepEqual(fromLichessAnalysis([{ eval: 20 }, { eval: 35, best: 'g1f3', judgment: { name: 'Inaccuracy' } }, { mate: -2 }, {}]),
    { ev: [20, 35, mateIn(-2)], bs: { 1: 'g1f3' } });
});

test('Lichess export with evaluations, clocks, time control and opening', () => {
  const j = { id: 'x1', variant: 'standard', speed: 'blitz', moves: 'e4 e5', createdAt: 5, winner: 'white', clock: { initial: 180, increment: 2 },
    opening: { name: 'King’s Pawn Game' }, clocks: [18003, 18003, 17650],
    players: { white: { user: { name: 'Bob' }, rating: 1650, analysis: { accuracy: 88 } }, black: { user: { name: 'x' }, rating: 1700 } },
    analysis: [{ eval: 18 }, { eval: 25 }] };
  const { games } = parseLichessGames(JSON.stringify(j), 'bob');
  assert.deepEqual(games[0], { id: 'x1', a: 'bob', c: 'w', m: 'e4 e5', t: 5, res: 'w', sp: 'blitz', tc: [180, 2], op: 'King’s Pawn Game', rt: 1650, ck: [180, 180, 177], ev: [18, 25], acc: 88 });
});

test('evaluations and clocks are kept for the newest games only', () => {
  const gs = [1, 2, 3].map(t => ({ id: 'g' + t, a: 'b', t, m: 'e4', ev: [1], ck: [1] }));
  const kept = mergeGames([], gs, 3000, 2);
  assert.deepEqual(kept.map(g => !!g.ev), [true, true, false]);
  assert.deepEqual(trimDetail(kept, 1).map(g => !!g.ck), [true, false, false]);
});

test('engine results as evaluations from White, and the positions of a game', async () => {
  const { toWhite, gamePositions } = await import('../src/analysis.js');
  assert.equal(toWhite({ kind: 'cp', value: 30 }, 0), 30);            // White to move
  assert.equal(toWhite({ kind: 'cp', value: 30 }, 1), -30);           // Black to move, Black better
  assert.equal(mateOf(toWhite({ kind: 'mate', value: 2 }, 1)), -2);   // Black mates in 2
  assert.equal(mateOf(toWhite({ kind: 'mate', value: -3 }, 0)), -3);  // White gets mated in 3
  assert.ok(toWhite(null, 3, 'mate') > 0 && toWhite(null, 4, 'mate') < 0 && toWhite(null, 5, 'draw') === 0);
  const ps = gamePositions('e4 e5 Nf3');
  assert.equal(ps.length, 4);
  assert.ok(ps[3].startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b'));
});

test('where you lose points: per game, by phase, opening, speed and time trouble', async () => {
  const { lossBreakdown, openingFamily, mateIn } = await import('../src/analysis.js');
  assert.equal(openingFamily('Sicilian Defense: Najdorf Variation'), 'Sicilian Defense');
  assert.equal(openingFamily(''), 'Unknown opening');
  // the Italian game from above: 4.Nxe5? and 5.Nxf7?? (short on time), both in the opening
  const g = { id: 'a', c: 'w', sp: 'blitz', op: 'Italian Game: Blackburne-Kostic Gambit', tc: [60, 0], m: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#',
    ev: [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, mateIn(-1), mateIn(-1), mateIn(-1)], ck: [60, 60, 59, 58, 57, 55, 40, 30, 8, 10, 8, 6, 5, 4] };
  const clean = { id: 'b', c: 'w', sp: 'rapid', op: 'Queen\'s Gambit Declined', m: 'd4 d5 c4', ev: [20, 25, 20] };
  const r = lossBreakdown([g, clean, { id: 'c', m: 'e4' }]);
  assert.equal(r.games, 2);
  // drops in win chance (-1..1) of 0.236 and 1.046: (0.236 + 1.046) / 2 = 0.64 points in that game, 0.32 a game
  assert.equal(r.lost, 0.32);
  assert.deepEqual(r.phase.map(p => [p.key, p.mistakes]), [['opening', 2], ['middlegame', 0], ['endgame', 0]]);
  assert.deepEqual(r.opening.map(o => [o.key, o.games, o.mistakes]), [['Italian Game', 1, 2], ['Queen\'s Gambit Declined', 1, 0]]);
  assert.deepEqual(r.speed.map(s => s.key), ['blitz', 'rapid']);
  assert.equal(r.speed[1].lost, 0);
  assert.equal(r.time.mistakes, 1);
  assert.equal(r.time.lost, 0.26); // 1.046 / 2 over two games
});
