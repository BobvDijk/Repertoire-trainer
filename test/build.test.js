import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.mjs';
import { posKey } from '../src/position.js';
import { buildCoverage, sanPath } from '../src/build.js';

const fenAfter = sans => { const c = new Chess(); sans.forEach(s => c.move(s)); return c.fen(); };
// explorer answers per position (by SAN path from the start)
const BOOK = {
  'e4': [{ san: 'e5', share: 0.5 }, { san: 'c5', share: 0.4 }, { san: 'a6', share: 0.002 }],
  'e4 e5 Nf3': [{ san: 'Nc6', share: 0.8 }, { san: 'd6', share: 0.15 }, { san: 'f6', share: 0.004 }],
  'e4 e5 Nf3 Nc6 Bb5': [{ san: 'a6', share: 0.7 }, { san: 'Nf6', share: 0.3 }],
  'e4 c5 Nf3': [{ san: 'd6', share: 0.5 }, { san: 'Nc6', share: 0.5 }],
  'e4 c5': [{ san: 'Nf3', share: 0.7 }, { san: 'Nc3', share: 0.2 }, { san: 'b4', share: 0.001 }],
};
const byFen = Object.fromEntries(Object.entries(BOOK).map(([k, v]) => [posKey(fenAfter(k.split(' '))), v]));
function fakes(rep) { // rep: list of SAN paths in the repertoire
  const moves = new Map(), calls = [];
  for (const path of rep) { const c = new Chess(); for (const s of path) { const k = posKey(c.fen()); (moves.get(k) || moves.set(k, new Set()).get(k)).add(s); c.move(s); } }
  return { repMoves: k => moves.get(k), explorer: async fen => { calls.push(fen); return byFen[posKey(fen)] || []; }, calls };
}
const START = new Chess().fen();

test('covers the likely opponent replies and lists where your move is needed, most likely first', async () => {
  const f = fakes([['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']]);
  const r = await buildCoverage({ start: { fen: START, path: [], p: 1 }, side: 'w', threshold: 1 / 200, ...f });
  // 1...c5 (40%), 2...d6 (7.5%) and 3...a6 / 3...Nf6 are added; 1...a6 (0.2%) and 2...f6 (0.2%) are too rare
  assert.deepEqual(r.add.map(p => p.join(' ')).sort(), ['e4 c5', 'e4 e5 Nf3 Nc6 Bb5 Nf6', 'e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 d6'].sort());
  // your move needed: after 3...a6 (28%), 1...c5 (40%), 3...Nf6 (12%), 2...d6 (7.5%) -> sorted by chance
  assert.deepEqual(r.todo.map(t => [t.path.join(' '), +t.p.toFixed(3)]), [['e4 c5', 0.4], ['e4 e5 Nf3 Nc6 Bb5 a6', 0.28], ['e4 e5 Nf3 Nc6 Bb5 Nf6', 0.12], ['e4 e5 Nf3 d6', 0.075]]);
  assert.equal(r.requests, 3); assert.equal(r.truncated, false);
});

test('your own moves keep the chance; existing replies are not added again', async () => {
  const f = fakes([['e4', 'e5', 'Nf3'], ['e4', 'c5', 'Nf3']]);
  const r = await buildCoverage({ start: { fen: START, path: [], p: 1 }, side: 'w', threshold: 1 / 200, ...f });
  assert.ok(!r.add.some(p => p.join(' ') === 'e4 e5'), 'already there');
  assert.ok(r.todo.some(t => t.path.join(' ') === 'e4 c5 Nf3 d6' && Math.abs(t.p - 0.2) < 1e-9), '0.4 x 0.5');
});

test('a higher threshold covers less; a start further in uses its own chance', async () => {
  const f = fakes([['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']]);
  const r = await buildCoverage({ start: { fen: START, path: [], p: 1 }, side: 'w', threshold: 1 / 10, ...f });
  assert.deepEqual(r.add.map(p => p.join(' ')).sort(), ['e4 c5', 'e4 e5 Nf3 Nc6 Bb5 Nf6', 'e4 e5 Nf3 Nc6 Bb5 a6'].sort());
  const g = fakes([['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']]);
  const from = ['e4', 'e5', 'Nf3'];
  const s = await buildCoverage({ start: { fen: fenAfter(from), path: from, p: 0.5 }, side: 'w', threshold: 1 / 10, ...g });
  assert.deepEqual(s.add.map(p => p.join(' ')).sort(), ['e4 e5 Nf3 Nc6 Bb5 Nf6', 'e4 e5 Nf3 Nc6 Bb5 a6'].sort(), '2...d6 is 0.075 < 0.1');
});

test('stops at the request limit, and says so', async () => {
  const f = fakes([['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']]);
  const r = await buildCoverage({ start: { fen: START, path: [], p: 1 }, side: 'w', threshold: 1 / 200, maxRequests: 1, ...f });
  assert.equal(r.requests, 1); assert.equal(r.truncated, true);
});

test('a Black repertoire: White\'s common replies are covered, your next moves become to-dos', async () => {
  const f = fakes([['e4', 'c5']]);   // as Black you answer 1.e4 with 1...c5; 1.e4 is 40% of games here
  const r = await buildCoverage({ start: { fen: fenAfter(['e4']), path: ['e4'], p: 0.4 }, side: 'b', threshold: 1 / 200, ...f });
  assert.deepEqual(r.add.map(p => p.join(' ')), ['e4 c5 Nf3', 'e4 c5 Nc3'], '2.b4 (0.04%) is too rare');
  assert.deepEqual(r.todo.map(t => [t.path.join(' '), +t.p.toFixed(2)]), [['e4 c5 Nf3', 0.28], ['e4 c5 Nc3', 0.08]]);
});

test('sanPath', () => {
  assert.equal(sanPath(['e4', 'c5', 'Nf3']), '1.e4 c5 2.Nf3');
  assert.equal(sanPath(['c5', 'Nf3'], 1, true), '1…c5 2.Nf3');
  assert.equal(sanPath([]), 'Start position');
});
