import test from 'node:test';
import assert from 'node:assert/strict';
import { pawns, structureOf, lineEnds } from '../src/structure.js';
import { Chess } from '../vendor/chess.mjs';

const after = moves => { const c = new Chess(); for (const m of moves.split(' ')) c.move(m); return c.fen(); };

test('pawns in a FEN', () => {
  const p = pawns(after('e4 c5'));
  assert.ok(p.w.has('e4') && !p.w.has('e2') && p.b.has('c5') && p.w.size === 8 && p.b.size === 8);
});

test('pawn structures by name', () => {
  const cases = [
    ['d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3', 'Carlsbad'],
    ['e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 dxc4 Bxc4', 'Isolated queen’s pawn (White)'],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6', 'Open Sicilian (Scheveningen / Najdorf)'],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5', 'Sicilian with …e5 (Boleslavsky)'],
    ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 d6', 'Maroczy bind'],
    ['e4 e6 d4 d5 e5 c5 c3', 'French chain'],
    ['e4 c6 d4 d5 e5 Bf5', 'Advance Caro-Kann'],
    ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5', 'King’s Indian (closed centre)'],
    ['d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6', 'Benoni'],
    ['d4 d5 e3 Nf6 Bd3 e6 f4', 'Stonewall (White)'],
    ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'Slav / Caro-Kann (open e-file)'],
    ['e4 e5 Nf3 Nc6', 'Centre: c2 d2 e4 v c7 d7 e5'],
  ];
  for (const [moves, name] of cases) assert.equal(structureOf(after(moves)), name, moves);
});

test('where lines end: distinct end positions, grouped by structure or chapter', () => {
  const line = (g, moves) => { const c = new Chess(), pos = [c.fen()]; for (const m of moves.split(' ')) { c.move(m); pos.push(c.fen()); } return { g, pos, n: pos.length - 1 }; };
  const key = (l, i) => l.pos[i].split(' ').slice(0, 4).join(' ');
  const ls = [line(0, 'e4 e6 d4 d5 e5 c5 c3'), line(0, 'e4 e6 d4 d5 e5 c5 c3'), line(1, 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3'), line(1, 'e4 e6 d4 d5 e5 Nc6'), { g: 1, pos: ['x'], n: 0 }];
  const s = lineEnds(ls, key);
  assert.deepEqual(s.map(g => [g.name, g.ends.length]), [['French chain', 2], ['Carlsbad', 1]]);
  assert.equal(s[0].ends.find(e => e.n === 2).l, ls[0]);
  const c = lineEnds(ls, key, 'chapter', g => ['French', 'QGD'][g]);
  assert.deepEqual(c.map(g => [g.name, g.ends.length]), [['QGD', 2], ['French', 1]]);
});
