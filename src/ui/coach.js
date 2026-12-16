// Plan: your training time per weekday, the suggested breakdown (which you can change), today's
// homework with what you've done, your streak and the week so far.
import { $, S, esc, save } from './dom.js';
import { A } from './state.js';
import { RV } from './games.js';
import { DAYS, DEFAULT_TIME, suggest, withOverrides, homework, minutesOn, dayIndex, doneSince, startOfDay } from '../coach.js';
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
  return { moves: moves || { due: 0, new: 0 }, puzzles: puzzleCounts(), plans: planCounts(), drills: drillCounts(), games, lost: lost() };
}
export const mixFor = data => withOverrides(suggest(data), S.mix || {});
const dateKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** Today's homework and how far you are: [{..., done}] plus totals. */
export function today(data) {
  const mins = minutesOn(S.tt), mix = mixFor(data), hw = homework(mins, mix, data), done = doneSince(A.cards, kindOf, startOfDay());
  const items = hw.map(h => ({ ...h, done: Math.min(h.n, done[h.kind] || 0) }));
  const goal = items.reduce((s, h) => s + h.n, 0), did = items.reduce((s, h) => s + h.done, 0);
  return { mins, mix, items, goal, did };
}
/** Remember how today went (for the streak and the week): {date: [done, goal]}, the last 60 days. */
export function logDay(t) {
  const days = { ...(S.days || {}) }, k = dateKey(), v = [t.did, t.goal];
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
  // minutes per weekday
  const tt = S.tt || DEFAULT_TIME;
  h += '<h4 style="margin-top:14px">Training time</h4><div class="row ttrow">' + DAYS.map((d, i) => '<label>' + d + '<input type="number" class="ttd" data-i="' + i + '" min="0" max="600" step="5" value="' + (+tt[i] || 0) + '"></label>').join('') + '</div><div class="sub">Minutes per day.</div>';
  $('#plan').innerHTML = h;
}
$('#plan').addEventListener('change', e => {
  const el = e.target;
  if (el.classList.contains('ttd')) { const tt = [...(S.tt || DEFAULT_TIME)]; tt[+el.dataset.i] = Math.max(0, Math.min(600, Math.round(+el.value || 0))); S.tt = tt; save(); $('#plan').dispatchEvent(new Event('coach')); }
  if (el.classList.contains('mixp')) { S.mix = { ...(S.mix || {}), [el.dataset.id]: Math.max(0, Math.min(100, Math.round(+el.value || 0))) }; save(); $('#plan').dispatchEvent(new Event('coach')); }
});
$('#plan').addEventListener('click', e => { if (e.target.closest('#mixreset')) { S.mix = {}; save(); $('#plan').dispatchEvent(new Event('coach')); } });

