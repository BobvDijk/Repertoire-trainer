// Plan: your training time per weekday, the suggested breakdown (which you can change), today's
// homework with what you've done, your streak and the week so far.
import { $, S, esc, save } from './dom.js';
import { A } from './state.js';
import { RV } from './games.js';
import { DAYS, DEFAULT_TIME, suggest, withOverrides, homework, minutesOn, dayIndex, doneSince, startOfDay, weekReport, goalPace } from '../coach.js';
import { progressStats, weakMoves } from '../stats.js';
import { moveLabel } from '../position.js';
import { pace } from './timing.js';
import { lossBreakdown } from '../analysis.js';
import { kindOf } from '../cards.js';
import { puzzleCounts } from './puzzles.js';
import { planCounts } from './notes.js';
import { drillCounts } from './drills.js';

const small = 'style="padding:4px 12px;min-height:0"';
let lossMemo = { k: '', v: null };
function lost() {
  const gs = RV.games.slice(0, 50).filter(g => g.ev && g.ev.length), k = gs.length + ':' + (gs[0] ? gs[0].id : '');
  if (lossMemo.k !== k) {
    const r = gs.length ? lossBreakdown(gs) : null;
    lossMemo = { k, v: r ? Object.fromEntries(r.phase.map(p => [p.key, p.lost])) : null };
  }
  return lossMemo.v;
}
/** Everything the coach looks at. moves: {due, new} from the repertoire; games: to review. */
export function coachData(moves, games) {
  return { moves: moves || { due: 0, new: 0 }, puzzles: puzzleCounts(), plans: planCounts(), drills: drillCounts(), games, lost: lost(), sec: pace() };
}
export const mixFor = data => withOverrides(suggest(data), S.mix || {});
const dateKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** Today's homework and how far you are: [{..., done}] plus totals. */
export function today(data) {
  const mins = minutesOn(S.tt), mix = mixFor(data), hw = homework(mins, mix, data), done = doneSince(A.cards, kindOf, startOfDay());
  const items = hw.map(h => ({ ...h, done: Math.min(h.n, done[h.kind] || 0) }));
  const goal = items.reduce((s, h) => s + h.n, 0), did = items.reduce((s, h) => s + h.done, 0);
  return { mins, mix, items, goal, did, kinds: done };
}
/** Remember how today went (for the streak and the week): {date: [done, goal]}, the last 60 days. */
export function logDay(t) {
  const known = A.lines.length ? progressStats(A.lines, A.chapters, A.cards).total.known : undefined;
  const days = { ...(S.days || {}) }, k = dateKey(), v = [t.did, t.goal, t.kinds, ...(known !== undefined ? [known] : [])];
  if (JSON.stringify(days[k]) === JSON.stringify(v)) return;
  days[k] = v;
  for (const d of Object.keys(days).sort().slice(0, -60)) delete days[d];
  S.days = days; save();
}
/** Days in a row with the homework done (rest days don't break it; today counts once done). */
export function streak(days, now = new Date()) {
  let s = 0;
  for (let i = 0; i < 400; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), v = days[dateKey(d)];
    if (v && v[1] > 0 && v[0] >= v[1]) s++;
    else if (i === 0 || (v && v[1] === 0) || (!v && minutesOn(S.tt, d) === 0)) continue;
    else break;
  }
  return s;
}

// Where Go takes you: the drill or review, or where to find more when nothing is due
const goFor = x => x.n ? x.go : x.id === 'middlegame' ? 'mid' : x.id === 'repertoire' ? 'train' : 'games';
export function renderCoach(moves, games) {
  const data = coachData(moves, games), t = today(data), days = S.days || {};
  logDay(t);
  const wk = DAYS.map((_, i) => { const d = new Date(); d.setDate(d.getDate() - dayIndex() + i); return days[dateKey(d)] || null; });
  const wDone = wk.reduce((s, v) => s + (v ? v[0] : 0), 0), wGoal = wk.reduce((s, v) => s + (v ? v[1] : 0), 0), st = streak(days);
  const bar = (a, b) => '<span class="hwbar"><i style="width:' + (b ? Math.round(100 * Math.min(1, a / b)) : 0) + '%"></i></span>';
  let h = '<h4>Today · ' + DAYS[dayIndex()] + ' · ' + t.mins + ' min</h4>'
    + (t.mins ? '<div class="sub">' + t.did + ' of ' + t.goal + ' done' + bar(t.did, t.goal) + (st ? ' · 🔥 ' + st + ' day' + (st === 1 ? '' : 's') + ' in a row' : '') + '</div>'
      + t.items.map(x => '<div class="secr hw"><div><b>' + esc(x.text) + '</b><div class="sub">' + esc(x.name) + ' · ' + x.minutes + ' min'
        + (x.n ? ' · ' + x.done + '/' + x.n + (x.done >= x.n ? ' ✓' : '') : '') + '</div></div><button data-go="' + goFor(x) + '" ' + small + '>Go</button></div>').join('')
      : '<div class="sub">A rest day. Set your training time below.</div>')
    + '<div class="sub" style="margin-top:6px">This week: ' + wDone + ' of ' + wGoal + ' items' + bar(wDone, wGoal) + '</div>';
  // the breakdown
  h += '<h4 style="margin-top:14px">How your time is split</h4><div class="sub">Suggested from what’s due and where you lose points; change any share, the others adjust.'
    + (S.mix && Object.keys(S.mix).length ? ' <button id="mixreset" ' + small + '>Reset to suggested</button>' : '') + '</div>'
    + t.mix.map(a => '<div class="mixr"><div class="row"><b>' + esc(a.name) + '</b><span style="flex:1"></span>'
      + '<input type="number" class="mixp" data-id="' + a.id + '" min="0" max="100" step="5" value="' + a.pct + '">%' + (a.mine ? ' <span class="sub">(yours)</span>' : '') + '</div>'
      + '<span class="hwbar wide"><i style="width:' + a.pct + '%"></i></span><div class="sub">' + esc(a.reason) + '</div></div>').join('');
  h += goalsHtml() + reportHtml(t);
  // minutes per weekday
  const tt = S.tt || DEFAULT_TIME;
  h += '<h4 style="margin-top:14px">Training time</h4><div class="row ttrow">' + DAYS.map((d, i) => '<label>' + d + '<input type="number" class="ttd" data-i="' + i + '" min="0" max="600" step="5" value="' + (+tt[i] || 0) + '"></label>').join('') + '</div><div class="sub">Minutes per day.</div>';
  $('#plan').innerHTML = h;
}
// Goals: know your White / Black repertoire by a date
function goalsHtml() {
  const sides = ['w', 'b'].filter(sd => A.lines.some(l => (l.side || 'w') === sd)), G = S.goals || {};
  if (!sides.length) return '';
  return '<h4 style="margin-top:14px">Goals</h4>' + sides.map(sd => {
    const st = progressStats(A.lines.filter(l => (l.side || 'w') === sd), A.chapters, A.cards).total, by = G[sd];
    const p = by ? goalPace(st.known, st.all, by) : null;
    return '<div class="mixr"><div class="row"><b>Know my ' + (sd === 'b' ? '⚫ Black' : '⚪ White') + ' repertoire by</b><input type="date" class="goald" data-s="' + sd + '" value="' + (by || '') + '">'
      + (by ? '<button class="goalx" data-s="' + sd + '" ' + small + '>✕</button>' : '') + '</div>'
      + '<span class="hwbar wide"><i style="width:' + (st.all ? Math.round(100 * st.known / st.all) : 0) + '%"></i></span><div class="sub">' + st.known + ' of ' + st.all + ' moves known'
      + (p ? (p.done ? ' · done!' : p.late ? ' · the date has passed: pick a new one' : ' · about ' + p.perDay + ' a day to get there (' + p.daysLeft + ' days left)') : '') + '</div></div>';
  }).join('');
}
// The week: what you did, what improved, weak spots, and next week's split
const ptsTxt = v => v ? v.toFixed(2).replace(/^0/, '') : '0';
function reportHtml(t) {
  const r = weekReport(S.days || {}), K = r.byKind, parts = [[K.move, 'move'], [K.puzzle, 'puzzle'], [K.plan, 'plan'], [K.endgame, 'endgame drill']].filter(([k]) => k).map(([k, w]) => k + ' ' + w + (k === 1 ? '' : 's'));
  let h = '<details class="lp" id="week"' + (dayIndex() === 0 ? ' open' : '') + '><summary><b>Your week</b> <span class="sub">' + r.done + ' items on ' + r.daysTrained + ' day' + (r.daysTrained === 1 ? '' : 's') + '</span></summary><ul class="wk">';
  h += '<li>You did ' + r.done + ' of ' + r.goal + ' homework items' + (parts.length ? ': ' + parts.join(', ') : '') + '; homework done on ' + r.daysMet + ' day' + (r.daysMet === 1 ? '' : 's') + '.</li>';
  if (r.known && r.known[1] !== r.known[0]) h += '<li>Moves known: ' + r.known[0] + ' → ' + r.known[1] + ' (' + (r.known[1] > r.known[0] ? '+' : '') + (r.known[1] - r.known[0]) + ').</li>';
  const wk = Date.now() - 7 * 864e5, an = RV.games.slice(0, 100).filter(g => g.ev && g.ev.length), now = an.filter(g => g.t >= wk), before = an.filter(g => g.t < wk);
  if (now.length && before.length) { const a = lossBreakdown(now).lost, b = lossBreakdown(before).lost; h += '<li>Points lost to mistakes per game: ' + ptsTxt(a) + ' this week, ' + ptsTxt(b) + ' before' + (a < b ? ' — better!' : '') + '.</li>'; }
  const weak = [];
  if (an.length) {
    const lb = lossBreakdown(an), ph = [...lb.phase].sort((x, y) => y.lost - x.lost)[0], op = lb.opening[0];
    if (ph && ph.lost) weak.push('the ' + ph.key + ' (' + ptsTxt(ph.lost) + ' a game)');
    if (op && op.lost && op.games > 1) weak.push(op.key + ' (' + ptsTxt(op.lost) + ' a game)');
  }
  const wm = A.lines.length ? weakMoves(A.lines, A.cards, 1)[0] : null;
  if (wm) weak.push(moveLabel(wm.l, wm.i, wm.l.mv[wm.i].san) + ' in your repertoire (wrong ' + wm.misses + '×)');
  if (weak.length) h += '<li>Weak spots: ' + weak.map(esc).join('; ') + '.</li>';
  h += '<li>Next week: ' + t.mix.filter(a => a.pct).map(a => esc(a.name) + ' ' + a.pct + '%').join(' · ') + '.</li>';
  return h + '</ul></details>';
}
$('#plan').addEventListener('change', e => {
  const el = e.target;
  if (el.classList.contains('goald')) { S.goals = { ...(S.goals || {}), [el.dataset.s]: el.value || undefined }; if (!el.value) delete S.goals[el.dataset.s]; save(); $('#plan').dispatchEvent(new Event('coach')); }
  if (el.classList.contains('ttd')) { const tt = [...(S.tt || DEFAULT_TIME)]; tt[+el.dataset.i] = Math.max(0, Math.min(600, Math.round(+el.value || 0))); S.tt = tt; save(); $('#plan').dispatchEvent(new Event('coach')); }
  if (el.classList.contains('mixp')) { S.mix = { ...(S.mix || {}), [el.dataset.id]: Math.max(0, Math.min(100, Math.round(+el.value || 0))) }; save(); $('#plan').dispatchEvent(new Event('coach')); }
});
$('#plan').addEventListener('click', e => {
  if (e.target.closest('#mixreset')) { S.mix = {}; save(); $('#plan').dispatchEvent(new Event('coach')); }
  const x = e.target.closest('.goalx'); if (x) { S.goals = { ...(S.goals || {}) }; delete S.goals[x.dataset.s]; save(); $('#plan').dispatchEvent(new Event('coach')); }
});

