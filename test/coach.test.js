import test from 'node:test';
import assert from 'node:assert/strict';
import { suggest, withOverrides, homework, roundTo100, minutesOn, dayIndex, doneSince, startOfDay } from '../src/coach.js';
import { kindOf } from '../src/cards.js';

const sum = xs => xs.reduce((s, a) => s + a.pct, 0);
const data = { moves: { due: 30, new: 10 }, puzzles: { due: 2, new: 6, all: 8 }, plans: { due: 0, new: 1, all: 1 }, drills: { due: 0, new: 7, all: 7 }, games: 1,
  lost: { opening: 0.05, middlegame: 0.3, endgame: 0.05 } };

test('weekdays and minutes', () => {
  assert.equal(dayIndex(new Date(2026, 11, 14)), 0); // a Monday
  assert.equal(dayIndex(new Date(2026, 11, 20)), 6); // Sunday
  assert.equal(minutesOn([10, 0, 0, 0, 0, 0, 45], new Date(2026, 11, 20)), 45);
  assert.equal(minutesOn(undefined, new Date(2026, 11, 14)), 20);
});

test('rounding to 100 in steps of 5', () => {
  assert.deepEqual(roundTo100({ a: 1, b: 1, c: 1 }), { a: 35, b: 35, c: 30 });
  assert.deepEqual(roundTo100({ a: 0, b: 2 }), { a: 0, b: 100 });
  assert.deepEqual(roundTo100({ a: 0, b: 0 }), { a: 100, b: 0 });
});

test('the suggested breakdown follows what is due and where you lose points', () => {
  const s = suggest(data), by = Object.fromEntries(s.map(a => [a.id, a]));
  assert.equal(sum(s), 100);
  assert.ok(s.every(a => a.pct % 5 === 0));
  assert.ok(by.mistakes.pct > by.endgame.pct, JSON.stringify(s));            // most points lost in the middlegame
  assert.match(by.repertoire.reason, /30 moves due, 10 new/);
  assert.match(by.middlegame.reason, /you lose most points here/);
  assert.match(by.mistakes.reason, /8 puzzles from your games · 1 game to review/);
  // nothing at all for an area: no time for it
  const none = suggest({ moves: { due: 0, new: 0 }, puzzles: { due: 0, new: 0 }, drills: { due: 5, new: 0 } });
  assert.equal(none.find(a => a.id === 'repertoire').pct, 0);
  assert.equal(none.find(a => a.id === 'mistakes').pct, 0);
  assert.equal(sum(none), 100);
});

test('your changes stay; the rest shares what is left', () => {
  const s = suggest(data);
  const o = withOverrides(s, { endgame: 50 });
  assert.equal(o.find(a => a.id === 'endgame').pct, 50);
  assert.ok(o.find(a => a.id === 'endgame').mine);
  assert.equal(sum(o), 100);
  const free = s.filter(a => a.id !== 'endgame'), fs = sum(free);
  for (const a of free) assert.ok(Math.abs(o.find(x => x.id === a.id).pct - a.pct / fs * 50) <= 1);
  assert.equal(sum(withOverrides(s, { endgame: 80, repertoire: 60 })), 100); // more than 100: scaled down
  assert.deepEqual(withOverrides(s, {}).map(a => a.pct), s.map(a => a.pct));
});

test("today's homework: the minutes split into items", () => {
  const mix = [{ id: 'repertoire', pct: 50 }, { id: 'mistakes', pct: 25 }, { id: 'middlegame', pct: 0 }, { id: 'endgame', pct: 25 }];
  const h = homework(20, mix, data);
  assert.deepEqual(h.map(x => [x.id, x.minutes, x.n]), [['repertoire', 10, 40], ['mistakes', 5, 5], ['endgame', 5, 2]]);
  assert.equal(h[0].text, 'Practise 40 moves');
  assert.equal(h[2].text, 'Drill 2 endgames');
  assert.equal(homework(0, mix, data)[0].n, 1); // at least one when there's something
});

test('what you did today, by kind', () => {
  const t = startOfDay(new Date(2026, 11, 16, 15)), cards = { k1: [1, t + 5], k2: [1, t - 5], 'puzzle:x': [0, t + 1, 1], 'endgame:kqk': [1, t + 9] };
  assert.deepEqual(doneSince(cards, kindOf, t), { move: 1, puzzle: 1, plan: 0, endgame: 1 });
});

test('the week: what you did, days trained, homework met, moves learned', async () => {
  const { weekReport, goalPace } = await import('../src/coach.js');
  const now = new Date(2026, 11, 16, 12);
  const days = { '2026-12-09': [0, 10, {}, 40], '2026-12-10': [12, 10, { move: 10, puzzle: 2 }, 42], '2026-12-14': [5, 10, { move: 5 }, 45], '2026-12-16': [10, 10, { endgame: 1, move: 9 }, 50] };
  const r = weekReport(days, now);
  assert.deepEqual(r, { done: 27, goal: 30, daysTrained: 3, daysMet: 2, byKind: { move: 24, puzzle: 2, plan: 0, endgame: 1 }, known: [40, 50] });
  assert.equal(weekReport({}, now).known, null);

  assert.deepEqual(goalPace(50, 150, '2026-12-25', now), { left: 100, daysLeft: 10, perDay: 10, done: false, late: false });
  assert.equal(goalPace(150, 150, '2026-12-25', now).done, true);
  assert.equal(goalPace(10, 150, '2026-12-01', now).late, true);
});

test('homework is sized by your pace when it is known', () => {
  const mix = [{ id: 'mistakes', pct: 100 }];
  assert.equal(homework(10, mix, { ...data, puzzles: { due: 50, new: 0 } })[0].n, 10);          // 60 s a puzzle
  assert.equal(homework(10, mix, { ...data, puzzles: { due: 50, new: 0 }, sec: { puzzle: 30 } })[0].n, 20);
});
