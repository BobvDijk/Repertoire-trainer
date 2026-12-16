import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketFor, ratingsFrom, explorerUrl, parseExplorer, commonReplies, ratingFromUser, shortCount } from '../src/book.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('your rating band and every band above it', () => {
  assert.equal(bucketFor(1750), 1600);
  assert.equal(bucketFor(900), 0);
  assert.equal(bucketFor(2700), 2500);
  assert.deepEqual(ratingsFrom(1750), [1600, 1800, 2000, 2200, 2500]);
  assert.deepEqual(ratingsFrom(2600), [2500]);
});

test('explorer URLs for Lichess players and Masters', () => {
  const u = new URL(explorerUrl('lichess', START, { rating: 1850 }));
  assert.equal(u.origin + u.pathname, 'https://explorer.lichess.ovh/lichess');
  assert.equal(u.searchParams.get('fen'), START);
  assert.equal(u.searchParams.get('ratings'), '1800,2000,2200,2500');
  assert.equal(u.searchParams.get('speeds'), 'blitz,rapid,classical');
  const m = new URL(explorerUrl('masters', START));
  assert.equal(m.pathname, '/masters');
  assert.equal(m.searchParams.get('ratings'), null);
});

test('parseExplorer: shares and results from your side', () => {
  const data = { opening: { eco: 'B10', name: 'Caro-Kann Defense' }, moves: [
    { uci: 'd2d4', san: 'd4', white: 60, draws: 20, black: 20 },
    { uci: 'b1c3', san: 'Nc3', white: 20, draws: 10, black: 20 },
  ] };
  const w = parseExplorer(data, 'w');
  assert.equal(w.total, 150); assert.equal(w.opening, 'B10 Caro-Kann Defense');
  assert.deepEqual(w.moves.map(m => [m.san, m.n, +m.share.toFixed(3), m.w, +m.score.toFixed(2)]), [['d4', 100, 0.667, 0.6, 0.7], ['Nc3', 50, 0.333, 0.4, 0.5]]);
  const b = parseExplorer(data, 'b');
  assert.equal(b.moves[0].w, 0.2); assert.equal(b.moves[0].l, 0.6);
  assert.deepEqual(parseExplorer({}, 'w'), { total: 0, opening: '', moves: [], games: [] });
});

test('commonReplies keeps replies played in at least 5% of games', () => {
  const p = parseExplorer({ moves: [
    { san: 'e5', uci: 'e7e5', white: 50, draws: 0, black: 50 },
    { san: 'c5', uci: 'c7c5', white: 40, draws: 0, black: 0 },
    { san: 'a6', uci: 'a7a6', white: 4, draws: 0, black: 0 },
  ] }, 'w');
  assert.deepEqual(commonReplies(p.moves).map(m => m.san), ['e5', 'c5']);
  assert.deepEqual(commonReplies(p.moves, 0.5).map(m => m.san), ['e5']);
});

test('rating from a Lichess user: best established blitz/rapid/classical rating', () => {
  assert.equal(ratingFromUser({ perfs: { blitz: { rating: 1650 }, rapid: { rating: 1720 }, bullet: { rating: 2000 } } }), 1720);
  assert.equal(ratingFromUser({ perfs: { rapid: { rating: 2100, prov: true }, blitz: { rating: 1500 } } }), 1500);
  assert.equal(ratingFromUser({ perfs: {} }), null);
});

test('shortCount', () => {
  assert.deepEqual([shortCount(950), shortCount(1234), shortCount(2000), shortCount(2345678)], ['950', '1.2k', '2k', '2.3M']);
});

test('parseExplorer: the top games through a position (Masters)', () => {
  const data = { moves: [{ uci: 'c7c5', san: 'c5', white: 3, draws: 3, black: 4 }], topGames: [
    { id: 'abc123', uci: 'c7c5', winner: 'black', white: { name: 'Anand, V.', rating: 2780 }, black: { name: 'Kasparov, G.', rating: 2850 }, year: 1995 },
    { id: 'def456', uci: 'g8f6', winner: null, white: { name: 'X' }, black: { name: 'Y' } },
  ] };
  const p = parseExplorer(data, 'b');
  assert.deepEqual(p.games[0], { id: 'abc123', white: 'Anand, V.', wr: 2780, black: 'Kasparov, G.', br: 2850, res: '0-1', year: 1995, san: 'c5' });
  assert.equal(p.games[1].res, '½-½'); assert.equal(p.games[1].san, '');
  assert.deepEqual(parseExplorer({ moves: [] }, 'w').games, []);
  assert.equal(new URL(explorerUrl('masters', START)).searchParams.get('topGames'), '8');
});
