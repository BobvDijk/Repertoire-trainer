import test from 'node:test';
import assert from 'node:assert/strict';
import { tbUrl, menCount, outcome, parseTb, goalOf, judge, bestReply } from '../src/tablebase.js';
import { ESSENTIALS } from '../src/endgames.js';
import { Chess } from '../vendor/chess.mjs';

test('tablebase answers, from the side to move', () => {
  assert.equal(tbUrl('8/8/8/4k3/8/8/8/3QK3 w - - 0 1'), 'https://tablebase.lichess.ovh/standard?fen=8%2F8%2F8%2F4k3%2F8%2F8%2F8%2F3QK3%20w%20-%20-%200%201');
  assert.equal(menCount('8/8/8/4k3/8/8/8/3QK3 w - - 0 1'), 3);
  assert.deepEqual(['win', 'cursed-win', 'draw', 'blessed-loss', 'loss', 'maybe-win', 'unknown'].map(outcome), ['win', 'draw', 'draw', 'draw', 'loss', 'win', null]);
  const tb = parseTb({ category: 'win', moves: [{ uci: 'd1d4', san: 'Qd4+', category: 'loss' }, { uci: 'd1a4', san: 'Qa4', category: 'draw' }, { uci: 'e1e2', san: 'Ke2', category: 'cursed-win' }] });
  assert.deepEqual(tb, { result: 'win', moves: [{ uci: 'd1d4', san: 'Qd4+', result: 'win' }, { uci: 'd1a4', san: 'Qa4', result: 'draw' }, { uci: 'e1e2', san: 'Ke2', result: 'draw' }] });
  assert.equal(goalOf(tb), 'win');
  assert.equal(goalOf(parseTb({ category: 'draw' })), 'draw');
  assert.equal(goalOf(parseTb({ category: 'loss' })), null);
  assert.deepEqual(judge(tb, 'd1d4', 'win'), { ok: true, result: 'win' });
  assert.deepEqual(judge(tb, 'd1a4', 'win'), { ok: false, result: 'draw' });
  assert.deepEqual(judge(tb, 'd1a4', 'draw'), { ok: true, result: 'draw' });
  assert.deepEqual(judge(tb, 'h1h2', 'win'), { ok: true, result: null });
  assert.equal(bestReply(tb).san, 'Qd4+');
});

test('the essential endgames are legal positions within the tablebase', () => {
  for (const e of ESSENTIALS) {
    const c = new Chess(e.fen);
    assert.ok(!c.isGameOver(), e.id);
    assert.ok(menCount(e.fen) <= 7, e.id);
    assert.ok(['win', 'draw'].includes(e.goal), e.id);
  }
  assert.equal(new Set(ESSENTIALS.map(e => e.id)).size, ESSENTIALS.length);
});
