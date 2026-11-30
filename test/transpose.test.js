import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLines, writePgn } from '../src/pgn.js';
import { followTranspositions, prepare } from '../src/position.js';

const sans = ls => ls.map(l => l.sans.join(' '));

test('a line that stops at a transposition continues along the other move order', () => {
  // Chess Tempo style: 1...e6 2.Bf4 d5 stops, because 1...d5 2.Bf4 e6 goes on
  const pgn = '1. d4 d5 (1... e6 2. Bf4 d5) 2. Bf4 e6 3. Nf3 {develop} Nf6 (3... c5 4. e3) 4. e3 *';
  const before = buildLines(pgn, 'w').lines, ids = before.map(l => l.id);
  const ls = followTranspositions(buildLines(pgn, 'w').lines);
  assert.deepEqual(sans(ls), ['d4 d5 Bf4 e6 Nf3 Nf6 e3', 'd4 d5 Bf4 e6 Nf3 c5 e3', 'd4 e6 Bf4 d5 Nf3 Nf6 e3']);
  const t = ls[2];
  assert.equal(t.tp, 4, 'its own moves');
  assert.equal(t.n, 7);
  assert.equal(t.cm[5], 'develop', 'comments come along');
  assert.deepEqual(ls.map(l => l.id), ids, 'ids (and progress) unchanged');
  assert.equal(ls[0].tp, undefined);
});

test('the continuation follows further transpositions, without looping', () => {
  const ls = followTranspositions(buildLines('1. Nf3 Nf6 (1... d5 2. d4) 2. d4 d5 *\n\n[Event "b"]\n\n1. d4 d5 2. Nf3 Nf6 3. c4 *', 'w').lines);
  assert.deepEqual(sans(ls), ['Nf3 Nf6 d4 d5 c4', 'Nf3 d5 d4 Nf6 c4', 'd4 d5 Nf3 Nf6 c4']);
  // a cycle (knights out and back) doesn't hang
  const c = followTranspositions(buildLines('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 *\n\n[Event "x"]\n\n1. Nf3 Nf6 *', 'w').lines);
  assert.ok(c[1].n <= 6);
});

test('real line ends and unreadable lines are left alone', () => {
  const ls = followTranspositions(buildLines('1. e4 e5 2. Nf3 *\n\n[Event "x"]\n\n1. d4 d5 2. Nbd3 *', 'w').lines);
  assert.deepEqual(ls.map(l => [l.tp, l.n]), [[undefined, 3], [undefined, 2]]);
  assert.equal(prepare(ls[1]).bad, true);
});

test('the export writes only the PGN’s own moves', () => {
  const pgn = '[Event "L"]\n\n1. d4 d5 (1... e6 2. Bf4 d5) 2. Bf4 e6 3. Nf3 *';
  const r = buildLines(pgn, 'w');
  followTranspositions(r.lines);
  assert.equal(writePgn(r.lines, r.chapters, 'w'), '[Event "L"]\n[Result "*"]\n\n1. d4 d5 (1... e6 2. Bf4 d5) 2. Bf4 e6 3. Nf3 *\n');
});
