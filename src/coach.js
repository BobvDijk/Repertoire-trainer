// Coach: how to spend your training time. Minutes per weekday, a suggested breakdown over the areas
// (from what's due and where you lose points), your own changes to it, and today's homework.

export const AREAS = [
  { id: 'repertoire', name: 'Repertoire', go: 'train' },
  { id: 'mistakes', name: 'Game mistakes', go: 'puzzles' },
  { id: 'middlegame', name: 'Middlegames', go: 'plans' },
  { id: 'endgame', name: 'Endgames', go: 'drills' },
];
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DEFAULT_TIME = [20, 20, 20, 20, 20, 30, 30];
/** Seconds an item takes, until the app has measured how long they take you. */
export const SECONDS = { move: 12, puzzle: 60, plan: 45, endgame: 150, game: 120 };
const BASE = { repertoire: 40, mistakes: 25, middlegame: 15, endgame: 20 };

/** Monday = 0 … Sunday = 6. */
export const dayIndex = (d = new Date()) => (d.getDay() + 6) % 7;
/** Minutes planned for a day: tt is [Mon … Sun] minutes. */
export const minutesOn = (tt, d = new Date()) => Math.max(0, +((tt || DEFAULT_TIME)[dayIndex(d)]) || 0);

const pts = v => v.toFixed(2).replace(/^0/, '');
const n = (k, one, many = one + 's') => k + ' ' + (k === 1 ? one : many);

/**
 * The suggested breakdown. data: {moves: {due, new}, puzzles, plans, drills: {due, new, all},
 * games (to review), lost: {opening, middlegame, endgame} points a game or null, sec (seconds per item)}.
 * Returns [{id, name, go, pct, reason}] with pct summing to 100 (multiples of 5).
 */
export function suggest(data) {
  const sec = { ...SECONDS, ...(data.sec || {}) }, todo = c => c ? (c.due || 0) + (c.new || 0) : 0;
  const need = { // minutes of work waiting in each area
    repertoire: ((data.moves ? data.moves.due : 0) * sec.move + Math.min(20, data.moves ? data.moves.new : 0) * sec.move * 1.5) / 60,
    mistakes: (todo(data.puzzles) * sec.puzzle + (data.games || 0) * sec.game) / 60,
    middlegame: todo(data.plans) * sec.plan / 60 + 5, // playing positions out and master games: always something to do
    endgame: todo(data.drills) * sec.endgame / 60,
  };
  const L = data.lost || {}, lo = L.opening || 0, lm = L.middlegame || 0, le = L.endgame || 0, tot = lo + lm + le;
  const share = tot ? { repertoire: lo / tot, mistakes: lm / tot, middlegame: lm / tot, endgame: le / tot } : {};
  const w = {};
  for (const a of AREAS) {
    if (!need[a.id]) { w[a.id] = 0; continue; }
    w[a.id] = BASE[a.id] * (1 + 1.5 * (share[a.id] || 0)) * Math.min(1.5, Math.max(0.3, need[a.id] / 10));
  }
  const pct = roundTo100(w);
  const reason = {
    repertoire: data.moves && (data.moves.due || data.moves.new) ? [data.moves.due ? n(data.moves.due, 'move') + ' due' : '', data.moves.new ? data.moves.new + ' new' : ''].filter(Boolean).join(', ') : 'nothing due',
    mistakes: [todo(data.puzzles) ? n(todo(data.puzzles), 'puzzle') + ' from your games' : '', data.games ? n(data.games, 'game') + ' to review' : '', lm ? pts(lm) + ' points a game lost in the middlegame' : ''].filter(Boolean).join(' · ') || 'nothing waiting',
    middlegame: [todo(data.plans) ? n(todo(data.plans), 'plan') + ' to recall' : 'write plans for where your lines end', 'play positions out'].join(' · '),
    endgame: [todo(data.drills) ? n(todo(data.drills), 'drill') + ' due' : 'nothing due', le ? pts(le) + ' points a game lost in endgames' : ''].filter(Boolean).join(' · '),
  };
  if (tot) { const top = Object.entries({ opening: lo, middlegame: lm, endgame: le }).sort((a, b) => b[1] - a[1])[0][0]; reason[{ opening: 'repertoire', middlegame: 'middlegame', endgame: 'endgame' }[top]] += ' · you lose most points here'; }
  return AREAS.map(a => ({ ...a, pct: pct[a.id], reason: reason[a.id] }));
}

/** Weights -> whole percentages in steps of 5 that add up to 100 (largest remainders first). */
export function roundTo100(w, step = 5) {
  const ids = Object.keys(w), sum = ids.reduce((s, k) => s + w[k], 0), out = {};
  if (!sum) { ids.forEach((k, i) => { out[k] = i ? 0 : 100; }); return out; }
  const raw = ids.map(k => [k, w[k] / sum * 100 / step]);
  let left = 100 / step;
  for (const [k, v] of raw) { out[k] = Math.floor(v); left -= out[k]; }
  for (const [k] of raw.sort((a, b) => (b[1] % 1) - (a[1] % 1)).filter(([k]) => w[k] > 0)) { if (left <= 0) break; out[k]++; left--; }
  for (const k of ids) out[k] *= step;
  return out;
}

/**
 * Your changes on top of the suggestion: overrides {id: pct} stay as you set them (up to 100 in all);
 * the other areas share what's left in the suggested proportions.
 */
export function withOverrides(sug, overrides = {}) {
  const fixed = sug.filter(a => overrides[a.id] !== undefined), free = sug.filter(a => overrides[a.id] === undefined);
  let F = fixed.reduce((s, a) => s + Math.max(0, +overrides[a.id] || 0), 0);
  const scale = F > 100 ? 100 / F : 1; F = Math.min(100, F);
  const freeSum = free.reduce((s, a) => s + a.pct, 0), left = 100 - F;
  const out = sug.map(a => {
    if (overrides[a.id] !== undefined) return { ...a, pct: Math.round(Math.max(0, +overrides[a.id] || 0) * scale), mine: true };
    return { ...a, pct: freeSum ? Math.round(a.pct / freeSum * left) : free.length ? Math.round(left / free.length) : 0 };
  });
  const diff = 100 - out.reduce((s, a) => s + a.pct, 0), adj = out.find(a => !a.mine && a.pct > 0) || out.find(a => !a.mine);
  if (diff && adj) adj.pct += diff;
  return out;
}

/**
 * Today's homework: minutes split by the breakdown, as items sized by how long they take.
 * Returns [{id, name, go, minutes, kind, n, text}] (n: how many to do; 0 when there's nothing).
 */
export function homework(minutes, mix, data) {
  const sec = { ...SECONDS, ...(data.sec || {}) }, todo = c => c ? (c.due || 0) + (c.new || 0) : 0;
  return mix.filter(a => a.pct > 0).map(a => {
    const m = Math.round(minutes * a.pct / 100), count = (kind, avail) => Math.min(avail, Math.max(avail ? 1 : 0, Math.floor(m * 60 / sec[kind])));
    if (a.id === 'repertoire') { const k = count('move', (data.moves ? data.moves.due + data.moves.new : 0)); return { ...a, minutes: m, kind: 'move', n: k, text: k ? 'Practise ' + n(k, 'move') : 'Nothing due: play through your lines' }; }
    if (a.id === 'mistakes') { const k = count('puzzle', todo(data.puzzles)); return { ...a, minutes: m, kind: 'puzzle', n: k, text: k ? 'Solve ' + n(k, 'puzzle') + ' from your games' : data.games ? 'Review your new games' : 'Analyse your recent games (Games)' }; }
    if (a.id === 'middlegame') { const k = count('plan', todo(data.plans)); return { ...a, minutes: m, kind: 'plan', n: k, text: (k ? 'Recall ' + n(k, 'plan') + ', then p' : 'P') + 'lay a position out against Stockfish' }; }
    const k = count('endgame', todo(data.drills)); return { ...a, minutes: m, kind: 'endgame', n: k, text: k ? 'Drill ' + n(k, 'endgame') : 'Nothing due: look at the endgames in your games' };
  });
}

/** Cards of each kind reviewed since `since` (e.g. the start of today): {move, puzzle, plan, endgame}. */
export function doneSince(cards, kindOf, since) {
  const out = { move: 0, puzzle: 0, plan: 0, endgame: 0 };
  for (const [id, c] of Object.entries(cards || {})) if (c && c[1] >= since) { const k = kindOf(id); if (k in out) out[k]++; }
  return out;
}
export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const dayKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
/**
 * The last 7 days (today included) from the day log {date: [done, goal, {kind: n}, known moves]}:
 * {done, goal, daysTrained, daysMet, byKind, known: [7 days ago or the first day logged, today] or null}.
 */
export function weekReport(days, now = new Date()) {
  const out = { done: 0, goal: 0, daysTrained: 0, daysMet: 0, byKind: { move: 0, puzzle: 0, plan: 0, endgame: 0 }, known: null };
  let first = null, last = null;
  for (let i = 6; i >= 0; i--) {
    const v = days[dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i))]; if (!v) continue;
    out.done += v[0]; out.goal += v[1]; if (v[0] > 0) out.daysTrained++; if (v[1] > 0 && v[0] >= v[1]) out.daysMet++;
    for (const k in out.byKind) out.byKind[k] += (v[2] && v[2][k]) || 0;
    if (v[3] !== undefined) { if (first === null) first = v[3]; last = v[3]; }
  }
  const before = days[dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7))];
  if (before && before[3] !== undefined) first = before[3];
  if (first !== null) out.known = [first, last];
  return out;
}

/**
 * A goal like "know my Black repertoire by March": known and all moves, the date (YYYY-MM-DD).
 * Returns {left, daysLeft, perDay (moves to learn a day), done, late}.
 */
export function goalPace(known, all, by, now = new Date()) {
  const end = new Date(by + 'T23:59:59'), daysLeft = Math.max(0, Math.ceil((end - now) / 864e5)), left = Math.max(0, all - known);
  return { left, daysLeft, perDay: left ? Math.ceil(left / Math.max(1, daysLeft)) : 0, done: !left, late: !!left && daysLeft === 0 };
}
