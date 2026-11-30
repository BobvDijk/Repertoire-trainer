import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInfo, forSide, scoreText, pvSan, gameOverText } from '../src/engine.js';

test('parseInfo reads depth, score and principal variation', () => {
  assert.deepEqual(parseInfo('info depth 18 seldepth 24 multipv 1 score cp 34 nodes 12345 nps 500000 hashfull 10 tbhits 0 time 900 pv e2e4 e7e5 g1f3'),
    { depth: 18, kind: 'cp', value: 34, pv: ['e2e4', 'e7e5', 'g1f3'] });
  assert.deepEqual(parseInfo('info depth 5 score mate -2 pv h5f7 e8e7 c4e6'), { depth: 5, kind: 'mate', value: -2, pv: ['h5f7', 'e8e7', 'c4e6'] });
  assert.equal(parseInfo('info depth 12 score cp 40 lowerbound nodes 1 pv e2e4'), null, 'bounds are skipped');
  assert.equal(parseInfo('info string NNUE evaluation using nn.bin'), null);
  assert.equal(parseInfo('bestmove e2e4 ponder e7e5'), null);
  assert.deepEqual(parseInfo('info depth 3 score cp 0 pv a7a8q').pv, ['a7a8q']);
});

test('scores are shown from your side', () => {
  const blackToMove = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const i = { depth: 10, kind: 'cp', value: -30, pv: [] };        // Black to move is worse by 0.3
  assert.equal(scoreText(forSide(i, blackToMove, 'w')), '+0.3');
  assert.equal(scoreText(forSide(i, blackToMove, 'b')), '−0.3');
  assert.equal(scoreText({ kind: 'cp', value: 2 }), '0.0');
  assert.equal(scoreText({ kind: 'mate', value: 3 }), '#3');
  assert.equal(scoreText({ kind: 'mate', value: -2 }), '#-2');
});

test('pvSan writes the engine line with move numbers', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.equal(pvSan(start, ['e2e4', 'e7e5', 'g1f3', 'b8c6']), '1.e4 e5 2.Nf3 Nc6');
  const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  assert.equal(pvSan(afterE4, ['c7c5', 'g1f3', 'd7d6']), '1…c5 2.Nf3 d6');
  assert.equal(pvSan(start, ['e2e4', 'e2e4']), '1.e4', 'stops at an illegal move');
  assert.equal(pvSan(start, ['a2a3', 'a7a6', 'b2b3', 'b7b6', 'c2c3', 'c7c6', 'd2d3'], 3), '1.a3 a6 2.b3');
});

test('gameOverText', () => {
  assert.equal(gameOverText('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'), 'Checkmate');
  assert.equal(gameOverText('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), 'Stalemate');
  assert.equal(gameOverText('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), '');
});
