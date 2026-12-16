import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, kindOf, cardId, dueness, isDue, status, summary, dueList, recordRight, recordWrong, recordLapse, addCard, kindCounts } from '../src/cards.js';

const H = 36e5, NOW = 1_700_000_000_000;
const MOVE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e4';

test('repertoire moves keep their plain key; other kinds have a prefix', () => {
  assert.equal(kindOf(MOVE), 'move');
  assert.equal(cardId('move', MOVE), MOVE);
  assert.equal(cardId('puzzle', 'g1:23'), 'puzzle:g1:23');
  assert.equal(kindOf('puzzle:g1:23'), 'puzzle');
  assert.equal(kindOf('endgame:lucena'), 'endgame');
  assert.equal(kindOf('nosuchkind:x'), 'move');
  for (const k of Object.keys(KINDS)) assert.ok(KINDS[k].name && KINDS[k].intervals.length);
});

test('a card goes new → due → learning → known, and back to due when it is time', () => {
  const c = {}, id = 'puzzle:a';
  assert.equal(status(c, id, NOW), 'new');
  assert.equal(dueness(c, id, NOW), 10);
  addCard(c, id, NOW);
  assert.equal(status(c, id, NOW), 'due');
  recordRight(c, id, NOW);
  assert.equal(status(c, id, NOW + H), 'learning');
  assert.equal(status(c, id, NOW + 4 * H), 'due');
  recordRight(c, id, NOW + 4 * H);
  assert.equal(status(c, id, NOW + 5 * H), 'known');
  assert.equal(isDue(c, id, NOW + 27 * H), false);
  assert.equal(isDue(c, id, NOW + 28 * H), true);
});

test('wrong starts the schedule over; a game mistake makes it due right away', () => {
  const c = { k: [5, NOW, 1] };
  recordWrong(c, 'k', NOW);
  assert.deepEqual(c.k, [1, NOW, 2]);
  assert.equal(isDue(c, 'k', NOW + 3 * H), false);
  recordLapse(c, 'k', NOW);
  assert.deepEqual(c.k, [0, NOW, 3]);
  assert.equal(isDue(c, 'k', NOW), true);
});

test('adding a card keeps one that is already there', () => {
  const c = { 'plan:x': [3, NOW, 0] };
  addCard(c, 'plan:x', NOW + H);
  assert.deepEqual(c['plan:x'], [3, NOW, 0]);
});

test('summary, due list (most overdue first) and counts per kind', () => {
  const c = { a: [1, NOW - 20 * H], b: [1, NOW - 5 * H], 'puzzle:p': [0, NOW], 'puzzle:q': [3, NOW] };
  assert.deepEqual(summary(c, ['a', 'b', 'puzzle:p', 'puzzle:q', 'new'], NOW), { known: 1, learning: 0, due: 3, new: 1, all: 5 });
  assert.deepEqual(dueList(c, ['b', 'a', 'puzzle:q', 'puzzle:p'], NOW), ['puzzle:p', 'a', 'b']);
  assert.deepEqual(kindCounts(c, NOW), { move: { all: 2, due: 2 }, puzzle: { all: 2, due: 1 } });
});
