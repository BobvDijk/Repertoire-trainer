import test from 'node:test';
import assert from 'node:assert/strict';
import { material, endgameType, gameEndgame, endgameStats } from '../src/endgames.js';

test('material and endgame types', () => {
  assert.deepEqual(material('8/5pk1/6p1/8/8/6P1/4RPK1/r7 w - - 0 40'), { w: 'R', b: 'R', pw: 2, pb: 2 });
  const cases = [
    ['8/5pk1/6p1/8/8/6P1/4RPK1/r7 w - - 0 40', 'Rook endgame'],
    ['8/5pk1/6p1/8/8/6P1/5PK1/8 w - - 0 40', 'Pawn endgame'],
    ['8/5pk1/6p1/4b3/8/6P1/4BPK1/8 w - - 0 40', 'Opposite-coloured bishops'],  // e5 dark, e2 light
    ['8/5pk1/6p1/3b4/8/6P1/4BPK1/8 w - - 0 40', 'Bishop endgame'],
    ['8/5pk1/6p1/4n3/8/6P1/4BPK1/8 w - - 0 40', 'Bishop vs knight'],
    ['8/5pk1/6p1/4n3/8/6P1/4RPK1/8 w - - 0 40', 'Rook vs minor piece'],
    ['8/5pk1/6p1/8/8/6P1/4QPK1/r7 w - - 0 40', 'Queen vs rook'],
    ['8/5pk1/6p1/8/8/6P1/3NRPK1/r7 w - - 0 40', 'Rook and minor vs rook'],
    ['8/5pk1/6p1/8/8/6P1/4NPK1/8 w - - 0 40', 'Knight vs pawns'],
    ['8/5pk1/6p1/1r6/8/6P1/3RRPK1/r7 w - - 0 40', 'Double rook endgame'],
    ['8/5pk1/6p1/8/8/6P1/3QRPK1/r7 w - - 0 40', 'Other (QR v R)'],
  ];
  for (const [fen, t] of cases) assert.equal(endgameType(fen), t, fen);
});

// 1.e4 e5 2.d4 exd4 3.Qxd4 Nc6 4.Qd1 ... a quick trade-down: queens, then everything off
const trade = 'e4 d5 exd5 Qxd5 Nc3 Qe5+ Qe2 Qxe2+ Bxe2 Nf6 d4 Bf5 Bf3 Nc6 Bxc6+ bxc6 Bf4 e6 O-O-O Bd6 Bxd6 cxd6 Nf3 O-O Nh4 Bg4 f3 Bh5 g4 Bg6 Nxg6 hxg6';

test('where a game reached the endgame, and how you did by type and by opening', () => {
  const e = gameEndgame({ m: trade });
  assert.ok(e && e.ply > 20, JSON.stringify(e));
  assert.match(e.type, /endgame|vs/i);
  const g1 = { m: trade, res: 'w', c: 'w', op: 'Scandinavian Defense: Mieses-Kotroc Variation' };
  const g2 = { m: trade, res: 'd', c: 'w', op: 'Scandinavian Defense' };
  const g3 = { m: 'e4 e5', res: 'l', c: 'w', op: 'King\'s Pawn Game' };
  const s = endgameStats([g1, g2, g3]);
  assert.equal(s.types.length, 1);
  assert.equal(s.types[0].games.length, 2);
  assert.equal(s.types[0].score, 0.75);
  assert.equal(s.types[0].lost, null); // no analysis
  assert.deepEqual(s.byOpening, [{ opening: 'Scandinavian Defense', games: 2, types: [[e.type, 2]] }]);
});
