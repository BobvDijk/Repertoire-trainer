import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLines } from '../src/pgn.js';
import { edgeKeys, posKeys, prepare } from '../src/position.js';
import { recordReview, recordMistake, recordGameMistake, dueness } from '../src/smart.js';
import { isMine, moveStatus, progressStats, weakMoves, repertoireMoveKeys } from '../src/stats.js';

const H = 36e5, NOW = 1_700_000_000_000;
const W = '[Event "Italian"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *\n\n[Event "QG"]\n\n1. d4 d5 2. c4 *';

test('isMine: White repertoire = odd plies, Black repertoire = even plies', () => {
  const [w] = buildLines('1. e4 e5 *', 'w').lines.map(prepare), [b] = buildLines('1. e4 e5 *', 'b').lines.map(prepare);
  assert.deepEqual([isMine(w, 1), isMine(w, 2), isMine(b, 1), isMine(b, 2)], [true, false, false, true]);
});

test('moveStatus: new, learning, due, known', () => {
  const e = {};
  assert.equal(moveStatus(e, 'k', NOW), 'new');
  recordReview(e, 'k', NOW);
  assert.equal(moveStatus(e, 'k', NOW + H), 'learning', 'seen once');
  assert.equal(moveStatus(e, 'k', NOW + 5 * H), 'due');
  recordReview(e, 'k', NOW + 5 * H);
  assert.equal(moveStatus(e, 'k', NOW + 6 * H), 'known', 'reviewed twice');
  recordMistake(e, 'k', NOW + 7 * H);
  assert.equal(moveStatus(e, 'k', NOW + 8 * H), 'learning', 'just got it wrong: not known');
});

test('progressStats counts your own moves once, in total and per chapter', () => {
  const r = buildLines(W, 'w'), ls = r.lines.map(prepare), e = {};
  // Italian has 3 own moves (e4, Nf3 shared; Bc4; d4 in the d6 line) and QG 2 (d4, c4)
  recordReview(e, edgeKeys(ls[0])[1], NOW);                        // 1.e4 seen once: learning
  recordReview(e, edgeKeys(ls[0])[3], NOW - 10 * H);               // 2.Nf3 due again
  const s = progressStats(ls, r.chapters, e, NOW);
  assert.deepEqual(s.total, { known: 0, learning: 1, due: 1, new: 4, all: 6 });
  assert.deepEqual(s.chapters.map(c => [c.name, c.learning, c.due, c.new, c.all]), [['♔ Italian', 1, 1, 2, 4], ['♔ QG', 0, 0, 2, 2]]);
});

test('mistakes are counted; weakMoves lists your most-missed moves first', () => {
  const ls = buildLines(W, 'w').lines.map(prepare), e = {}, k = edgeKeys(ls[0]);
  recordMistake(e, k[3], NOW); recordMistake(e, k[3], NOW + 1);   // 2.Nf3 wrong twice
  recordReview(e, k[3], NOW + 2);
  assert.equal(e[k[3]][2], 2, 'a review keeps the mistake count');
  recordMistake(e, k[5], NOW);                                     // 3.Bc4 once
  recordMistake(e, k[2], NOW);                                     // 1...e5 is not your move: not listed
  const w = weakMoves(ls, e);
  assert.deepEqual(w.map(x => [x.l.mv[x.i].san, x.misses]), [['Nf3', 2], ['Bc4', 1]]);
});

test('a game mistake makes the move due right away', () => {
  const e = { k: [5, NOW] };
  recordGameMistake(e, 'k', NOW);
  assert.deepEqual(e.k, [0, NOW, 1]);
  assert.equal(dueness(e, 'k', NOW), 10, 'due at once (no divide-by-zero at the same millisecond)');
  assert.equal(moveStatus(e, 'k', NOW), 'due');
});

test('repertoireMoveKeys finds the repertoire move(s) in a position, check marks or not', () => {
  const ls = buildLines('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# *\n\n[Event "b"]\n\n1. e4 e5 2. Nf3 *', 'w').lines.map(prepare);
  const afterE5 = posKeys(ls[0])[2];
  assert.deepEqual(repertoireMoveKeys(ls, afterE5, ['Qh5', 'Nf3']).sort(), [edgeKeys(ls[0])[3], edgeKeys(ls[1])[3]].sort());
  assert.deepEqual(repertoireMoveKeys(ls, posKeys(ls[0])[6], ['Qxf7']), [edgeKeys(ls[0])[7]]);
  assert.deepEqual(repertoireMoveKeys(ls, afterE5, ['d4']), []);
});
