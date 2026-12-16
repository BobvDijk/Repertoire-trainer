import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeNotes, sameNotes, setNote, planNotes } from '../src/notes.js';
import { decide } from '../src/sync.js';

test('notes: set, clear and the plan cards they make', () => {
  const n = {};
  setNote(n, 'k1', { x: '  Minority attack ', f: 'fen1', s: 'w', n: 'QGD' }, 100);
  setNote(n, 'k2', { x: 'gone', f: 'fen2', s: 'b' }, 100);
  setNote(n, 'k2', { x: '', f: 'fen2', s: 'b' }, 200);
  assert.deepEqual(n.k1, { x: 'Minority attack', f: 'fen1', s: 'w', n: 'QGD', t: 100 });
  assert.deepEqual(planNotes(n).map(p => [p.key, p.id, p.x]), [['k1', 'plan:k1', 'Minority attack']]);
});

test('notes from two devices: per position the newest change wins, clearing included', () => {
  const a = { k1: { x: 'old', t: 1 }, k2: { x: 'keep', t: 5 }, k3: { x: 'mine', t: 2 } };
  const b = { k1: { x: 'new', t: 3 }, k2: { x: '', t: 4 }, k4: { x: 'theirs', t: 1 }, k3: { x: '', t: 9 } };
  const m = mergeNotes(a, b);
  assert.deepEqual(m, { k1: { x: 'new', t: 3 }, k2: { x: 'keep', t: 5 }, k3: { x: '', t: 9 }, k4: { x: 'theirs', t: 1 } });
  assert.ok(sameNotes(m, mergeNotes(b, a)));
  // the sync engine merges both ways
  const d = decide('notes', { v: a, t: 1 }, { v: b, t: 2 });
  assert.deepEqual(d.apply, m); assert.deepEqual(d.push, m);
});
