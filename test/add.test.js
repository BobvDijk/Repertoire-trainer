import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLines, addLines, writePgn, renumber, ADDED_CHAPTER } from '../src/pgn.js';

const PGN = '[Event "Italian"]\n\n1. e4 e5 2. Nf3 {main} Nc6 3. Bc4 *\n\n[Event "QG"]\n\n1. d4 d5 2. c4 *';
const sans = ls => ls.map(l => l.sans.join(' '));
const build = adds => { const r = addLines(buildLines(PGN, 'w'), adds, 'w'); renumber(r.lines, r.chapters); return r; };

test('a new move becomes a line in its chapter, after the line it branches from', () => {
  const r = build([{ cn: 'Italian', sans: ['e4', 'e5', 'Nf3', 'd6', 'd4'] }]);
  assert.deepEqual(sans(r.lines), ['e4 e5 Nf3 Nc6 Bc4', 'e4 e5 Nf3 d6 d4', 'd4 d5 c4']);
  const l = r.lines[1];
  assert.equal(l.g, 0); assert.equal(l.name, '♔ Italian'); assert.equal(l.added, true);
  assert.deepEqual(l.cm, ['', '', '', 'main', '', ''], 'comments of the shared moves come along');
  assert.deepEqual(r.chapters.map(c => c.count), [2, 1]);
});

test('extending a line replaces it; an addition already in a line changes nothing', () => {
  const ext = build([{ cn: 'Italian', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'] }]);
  assert.deepEqual(sans(ext.lines), ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'd4 d5 c4']);
  // building it up move by move gives the same result
  const steps = build([{ cn: 'Italian', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] }, { cn: 'Italian', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'] }]);
  assert.deepEqual(sans(steps.lines), sans(ext.lines));
  assert.deepEqual(sans(build([{ cn: 'Italian', sans: ['e4', 'e5'] }]).lines), ['e4 e5 Nf3 Nc6 Bc4', 'd4 d5 c4']);
});

test('ids match a re-import of the export, so progress is kept', () => {
  const r = build([{ cn: 'Italian', sans: ['e4', 'e5', 'Nf3', 'd6', 'd4'] }]);
  const out = writePgn(r.lines, r.chapters, 'w');
  assert.match(out, /2\. Nf3 \{main\} 2\.\.\. Nc6 \(2\.\.\. d6 3\. d4\) 3\. Bc4/);
  assert.deepEqual(buildLines(out, 'w').lines.map(l => l.id), r.lines.map(l => l.id));
});

test('moves for a chapter that is no longer in the PGN get a chapter of their own', () => {
  const r = build([{ cn: 'Gone', sans: ['c4', 'e5'] }]);
  assert.deepEqual(r.chapters.map(c => [c.name, c.count]), [['♔ Italian', 1], ['♔ QG', 1], ['♔ ' + ADDED_CHAPTER, 1]]);
  assert.equal(r.lines[2].g, 2);
  assert.match(writePgn(r.lines, r.chapters, 'w'), /\[Event "Added in the app"\]\n\[Result "\*"\]\n\n1\. c4 e5 \*/);
});
