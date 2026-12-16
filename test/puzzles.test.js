import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzlesFrom, verdict } from '../src/puzzles.js';
import { mateIn } from '../src/analysis.js';
import { kindOf } from '../src/cards.js';

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5? (better Nxd4) Qg5 5.Nxf7?? (no better move known) ...
const g = { id: 'an1', a: 'bob', t: 2000, c: 'w', m: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#',
  ev: [30, 25, 30, 30, 25, 120, -10, 80, -800, -900, -950, mateIn(-1), mateIn(-1), mateIn(-1)], bs: { 6: 'f3d4' } };

test('puzzles: your mistakes and blunders with a known better move, newest games first', () => {
  const older = { ...g, id: 'old', t: 1000 }, plain = { id: 'p', t: 3000, c: 'w', m: 'd4 d5' };
  const ps = puzzlesFrom([older, plain, g]);
  assert.deepEqual(ps.map(p => p.id), ['puzzle:bob:an1:6', 'puzzle:bob:old:6']);
  assert.equal(kindOf(ps[0].id), 'puzzle');
  assert.equal(ps[0].m.san, 'Nxe5'); assert.equal(ps[0].m.best, 'Nxd4');
  assert.match(ps[0].m.fen, /^r1bqkbnr\/pppp1ppp\/8\/4p3\/2BnP3\/5N2/);
});

test('puzzle answers: the best move, the move you played, or checked with the engine', () => {
  const [p] = puzzlesFrom([g]);
  assert.equal(verdict(p, 'Nxd4'), 'best');
  assert.equal(verdict(p, 'Nxe5'), 'played');
  assert.equal(verdict(p, 'O-O'), 'check');
  assert.equal(verdict(p, 'O-O', 100), 'good');  // +1.0 after it, +1.2 before: about as good
  assert.equal(verdict(p, 'O-O', 20), 'bad');    // +0.2: gives most of the advantage away
  // as Black, evaluations count the other way round
  const b = { ...p, g: { ...p.g, c: 'b' }, m: { ...p.m, before: -300 } };
  assert.equal(verdict(b, 'x', -280), 'good');
  assert.equal(verdict(b, 'x', 0), 'bad');
});
