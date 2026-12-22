import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLines, buildLines, linesToTree, renumber, treeToMovetext } from '../src/pgn.js';
import { applyRemovals, branchPly, edgeKeys, followTranspositions, lineKey, posKeys, removeMoves, truncateLine, prepare } from '../src/position.js';

const REP = '1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 (3. Bc4 Bc5 4. c3) a6 *';
const fresh = () => buildLines(REP, 'w');
const sans = ls => ls.map(l => l.sans.join(' '));
// edge key of the move at ply i of the first line whose moves start with `prefix`
const edge = (ls, prefix) => { const l = ls.find(x => x.sans.join(' ').startsWith(prefix)); return edgeKeys(l)[prefix.split(' ').length]; };

test('removing a move with siblings drops the lines through it; others are untouched objects', () => {
  const { lines } = fresh();
  const r = removeMoves(lines, new Set([edge(lines, 'e4 e5 Nf3 Nc6 Bc4')]));
  assert.equal(r.changed, 1);
  assert.deepEqual(sans(r.lines), ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 d6 d4']);
  assert.equal(r.lines[0], lines[0], 'same object -> same id and progress');
});

test('removing the only move cuts the line short instead of deleting it', () => {
  const { lines } = fresh();
  const r = removeMoves(lines, new Set([edge(lines, 'e4 e5 Nf3 d6 d4')]));
  assert.deepEqual(sans(r.lines), ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 e5 Nf3 d6']);
  const cut = r.lines[2];
  assert.equal(cut.cm.length, 5); assert.equal(cut.pos, undefined);
  assert.equal(prepare(cut).n, 4);
  assert.notEqual(cut.id, lines[2].id);
});

test('a cut line that is the start of another line, or a duplicate, disappears', () => {
  const { lines } = fresh();
  // removing 3.Bb5 leaves "e4 e5 Nf3 Nc6", already covered by the 3.Bc4 line
  const r = removeMoves(lines, new Set([edge(lines, 'e4 e5 Nf3 Nc6 Bb5')]));
  assert.deepEqual(sans(r.lines), ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 e5 Nf3 d6 d4']);
  // removing both 3rd moves cuts two lines to the same "e4 e5 Nf3 Nc6": kept once
  const r2 = removeMoves(lines, new Set([edge(lines, 'e4 e5 Nf3 Nc6 Bb5'), edge(lines, 'e4 e5 Nf3 Nc6 Bc4')]));
  assert.deepEqual(sans(r2.lines), ['e4 e5 Nf3 Nc6', 'e4 e5 Nf3 d6 d4']);
});

test('removing the first move deletes every line through it', () => {
  const { lines } = fresh();
  assert.deepEqual(removeMoves(lines, new Set([edgeKeys(lines[0])[1]])).lines, []);
});

test('removal works by position, so a transposition loses the move too', () => {
  const { lines } = buildLines('1. d4 d5 2. Nf3 Nf6 3. c4 *\n\n[Event "b"]\n\n1. Nf3 d5 2. d4 Nf6 3. c4 *', 'w');
  const k = edgeKeys(lines[0])[5]; // 3.c4 after 1.d4 d5 2.Nf3 Nf6
  assert.equal(edgeKeys(lines[1])[5], k, 'same position, same move');
  const r = removeMoves(lines, new Set([k]));
  assert.deepEqual(sans(r.lines), ['d4 d5 Nf3 Nf6', 'Nf3 d5 d4 Nf6']);
});

test('nothing removed returns the input', () => {
  const { lines } = fresh();
  assert.equal(removeMoves(lines, new Set()).lines, lines);
  assert.equal(removeMoves(lines, null).changed, 0);
});

test('truncateLine keeps comments and arrows for the kept moves', () => {
  const [l] = buildLines('{start} 1. e4 {a} e5 {b} 2. Nf3 {c} *', 'w').lines;
  posKeys(l);
  const t = truncateLine(l, 2);
  assert.deepEqual(t.cm, ['start', 'a', 'b']); assert.equal(t.pk, undefined);
});

test('renumber recounts lines per chapter', () => {
  const { lines, chapters } = buildLines('[Event "A"]\n\n1. e4 e5 (1... c5) *\n\n[Event "B"]\n\n1. d4 d5 *', 'w');
  const kept = lines.filter(l => l.sans[1] !== 'e5');
  renumber(kept, chapters);
  assert.deepEqual(kept.map(l => [l.g, l.k, l.of]), [[0, 1, 1], [1, 1, 1]]);
  assert.deepEqual(chapters.map(c => c.count), [1, 1]);
});

/* ---------- removing a whole line ---------- */
const rmLine = l => ({ k: lineKey(l) });
const named = (ls, text) => ls.find(l => l.sans.join(' ') === text);

test('branchPly: the first move no other line has', () => {
  const { lines } = fresh();
  assert.deepEqual(lines.map(l => branchPly(lines, l)), [5, 5, 4]);
  assert.equal(branchPly([lines[0]], lines[0]), 1, 'the only line branches off at its first move');
});

test('removing a line leaves the others untouched', () => {
  const { lines } = fresh();
  const r = applyRemovals(lines, [rmLine(lines[1])]);
  assert.deepEqual(sans(r), ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 d6 d4']);
  assert.equal(r[0], lines[0]); assert.equal(r[1], lines[2]);
});

test('removing the only line of a chapter leaves no stub, also when another chapter shares its start', () => {
  const { lines } = buildLines('[Event "A"]\n\n1. e4 e5 2. Nf3 *\n\n[Event "B"]\n\n1. e4 e5 2. Nc3 *', 'w');
  assert.deepEqual(sans(applyRemovals(lines, [rmLine(lines[1])])), ['e4 e5 Nf3']);
});

test('the same moves in another chapter stay when one of the two lines is removed', () => {
  const { lines } = buildLines('[Event "A"]\n\n1. e4 e5 *\n\n[Event "B"]\n\n1. e4 e5 *', 'w');
  assert.equal(branchPly(lines, lines[0]), 0);
  assert.deepEqual(applyRemovals(lines, [rmLine(lines[0])]).map(l => l.cn), ['B']);
});

const TP = '1. d4 d5 (1... e6 2. Bf4 d5) 2. Bf4 e6 3. e3 {solid} c5 *';
test('a line that transposed into the removed line keeps its continuation, also in the export', () => {
  const { lines } = buildLines(TP, 'w');
  const r = followTranspositions(applyRemovals(lines, [rmLine(named(lines, 'd4 d5 Bf4 e6 e3 c5'))]));
  assert.deepEqual(sans(r), ['d4 e6 Bf4 d5 e3 c5']);
  assert.equal(r[0].cm[5], 'solid');
  assert.equal(treeToMovetext(linesToTree(r)), '1. d4 e6 2. Bf4 d5 3. e3 {solid} 3... c5 *');
  // and removing that line too removes it all
  assert.deepEqual(applyRemovals(buildLines(TP, 'w').lines, lines.map(rmLine)), []);
});

test('moves borrowed from where the removed line branches off go with it', () => {
  const { lines } = buildLines('[Event "A"]\n\n1. d4 d5 *\n\n[Event "B"]\n\n1. d4 d5 2. c4 e6 *', 'w');
  assert.deepEqual(sans(followTranspositions(applyRemovals(lines, [rmLine(lines[1])]))), ['d4 d5']);
});

test('moves and lines removed after each other, in either order', () => {
  const { lines } = fresh(), c3 = { k: edge(lines, 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3') }, others = ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 d6 d4'];
  const cut = applyRemovals(lines, [c3]);
  assert.deepEqual(sans(applyRemovals(fresh().lines, [c3, rmLine(named(cut, 'e4 e5 Nf3 Nc6 Bc4 Bc5'))])), others);
  assert.deepEqual(sans(applyRemovals(fresh().lines, [rmLine(lines[1]), c3])), others);
});

test('the start of a removed line can be added again', () => {
  const adds = [{ cn: fresh().lines[0].cn, sans: 'e4 e5 Nf3 Nc6 Bc4'.split(' ') }], r = addLines(fresh(), adds, 'w');
  assert.deepEqual(sans(applyRemovals(r.lines, [rmLine(fresh().lines[1])], adds)), ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 Nc6 Bc4', 'e4 e5 Nf3 d6 d4']);
});
