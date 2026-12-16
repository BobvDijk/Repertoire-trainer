// Sections: Repertoire · Games · Train · Plan. The board stays on screen in each; what's next to it
// changes. Train is practice mode; leaving it goes back to the mode you were in before.
import { $, S, save, esc } from './dom.js';
import { A } from './state.js';
import { setMode } from './board.js';
import { rvRender } from './games.js';
import { renderMistakes, stopAnalysis } from './mistakes.js';
import { show } from './player.js';
import { progressStats } from '../stats.js';
import { KINDS, kindCounts } from '../cards.js';
import { puzzleHtml, puzzleCounts, startPuzzles } from './puzzles.js';
import { planHtml, planCounts, startPlans } from './notes.js';
import { drillHtml, drillCounts, startDrills } from './drills.js';

export const SECTIONS = ['repertoire', 'games', 'train', 'plan'];
const small = 'style="padding:4px 12px;min-height:0"';

/** Go to a section (e.g. from the section bar or a button in Plan). */
export function setSec(sec) {
  if (sec === 'train' && S.mode !== 'practice') setMode('practice');
  else if (sec !== 'train' && S.mode === 'practice') setMode(S.back && S.back !== 'practice' ? S.back : 'full');
  S.sec = sec; save(); showSec();
}
/** After the mode changed (mode menu, Practise buttons, another device): Train follows practice. */
export function secFromMode() {
  if (S.mode === 'practice') S.sec = 'train';
  else if (S.sec === 'train' || !SECTIONS.includes(S.sec)) S.sec = 'repertoire';
  showSec();
}
function showSec() {
  const sec = S.sec;
  document.body.dataset.sec = sec;
  for (const b of document.querySelectorAll('#secs button')) b.classList.toggle('on', b.dataset.sec === sec);
  if (sec === 'games') { if ($('#rv').open) rvRender(); else $('#rv').open = true; renderMistakes(); } // the review (opening it checks for new games)
  else { stopAnalysis(); if (A.preview && A.cur) show(); } // analysing games only runs in Games; a game position was on the board
  if (sec === 'train') renderTrain();
  if (sec === 'plan') renderPlan();
  badges();
}
/** Something changed (a move reviewed, a repertoire loaded): update the counts, a moment later. */
let rt = null;
export function secRefresh() {
  clearTimeout(rt);
  rt = setTimeout(() => { badges(); if (S.sec === 'train') renderTrain(); else if (S.sec === 'plan') renderPlan(); }, 300);
}
$('#secs').onclick = e => { const b = e.target.closest('button[data-sec]'); if (b) setSec(b.dataset.sec); };

// What's due in your repertoire (your own moves), and other cards once there are more kinds.
function dueNow() {
  const t = progressStats(A.lines, A.chapters, A.cards).total;
  const other = Object.entries(kindCounts(A.cards)).filter(([k]) => k !== 'move');
  return { moves: t, other };
}
const gamesToReview = () => +((($('#rvnew').textContent || '').match(/\d+/) || [0])[0]);
function badges() {
  const n = gamesToReview(); $('#secgn').textContent = n ? String(n) : '';
  const d = A.lines.length ? dueNow().moves : null, pz = puzzleCounts(), pn = planCounts(), dr = drillCounts(), t = (d ? d.due : 0) + pz.due + pz.new + pn.due + pn.new + dr.due;
  $('#sectn').textContent = t ? String(t) : '';
}
new MutationObserver(badges).observe($('#rvnew'), { childList: true, characterData: true, subtree: true });

function renderTrain() {
  const { moves: m, other } = dueNow();
  $('#train').innerHTML = '<h4>Train</h4><div class="sub">' + (m.all ? m.due + ' of your moves due' + (m.new ? ', ' + m.new + ' new' : '') + ' (' + m.all + ' in your repertoire).' : 'Load a repertoire to train it.')
    + other.filter(([k]) => k !== 'puzzle' && k !== 'plan' && k !== 'endgame').map(([k, c]) => ' ' + esc(KINDS[k].name) + ': ' + c.due + ' due.').join('') + '</div>' + puzzleHtml() + planHtml() + drillHtml();
}
function renderPlan() {
  const { moves: m } = dueNow(), g = gamesToReview(), pz = puzzleCounts(), pn = planCounts(), dr = drillCounts();
  $('#plan').innerHTML = '<h4>Today</h4>'
    + '<div class="secr"><div><b>Repertoire</b><div class="sub">' + (m.due ? m.due + ' moves due' : 'Nothing due') + (m.new ? ' · ' + m.new + ' new' : '') + '</div></div><button data-go="train" ' + small + '>Practise</button></div>'
    + (pz.all ? '<div class="secr"><div><b>Puzzles from your games</b><div class="sub">' + (pz.due + pz.new ? pz.due + pz.new + ' due' : 'Nothing due') + '</div></div><button data-go="puzzles" ' + small + '>Solve</button></div>' : '')
    + (pn.all ? '<div class="secr"><div><b>Middlegame plans</b><div class="sub">' + (pn.due + pn.new ? pn.due + pn.new + ' due' : 'Nothing due') + '</div></div><button data-go="plans" ' + small + '>Review</button></div>' : '')
    + '<div class="secr"><div><b>Endgame drills</b><div class="sub">' + (dr.due + dr.new ? dr.due + dr.new + ' due' : 'Nothing due') + '</div></div><button data-go="drills" ' + small + '>Drill</button></div>'
    + '<div class="secr"><div><b>Your Lichess games</b><div class="sub">' + (g ? g + ' to review' : 'Nothing new to review') + '</div></div><button data-go="games" ' + small + '>Review</button></div>'
    + '<div class="sub" style="margin-top:8px">Coming here: training time per weekday, a suggested breakdown you can change, daily homework and a weekly report.</div>';
}
$('#plan').onclick = e => {
  const b = e.target.closest('button[data-go]'); if (!b) return;
  if (b.dataset.go === 'puzzles') { setSec('train'); startPuzzles(); } else if (b.dataset.go === 'plans') { setSec('train'); startPlans(); } else if (b.dataset.go === 'drills') { setSec('train'); startDrills(); } else setSec(b.dataset.go);
};
