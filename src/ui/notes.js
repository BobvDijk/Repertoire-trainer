// Your notes and plans per position (Middlegames tab), and reviewing them in Train ("what's the plan?").
import { $, esc, load, store, saveCards } from './dom.js';
import { A } from './state.js';
import { drawBoard, drawArrows, show } from './player.js';
import { PR, prStep } from './practice.js';
import { posKeys } from '../position.js';
import { planNotes, setNote } from '../notes.js';
import { summary, dueList, recordRight, recordWrong } from '../cards.js';
import { secRefresh } from './sections.js';
import { measure } from './timing.js';
import { lichessLink } from './record.js';

A.NOTES = load('rp-notes', {});
const saveNotes = () => { store('rp-notes', A.NOTES); A.syncDirty('notes'); };
const keyHere = () => A.cur ? posKeys(A.cur)[A.mi] : null;
/** The note on the position on the board, if any. */
export const noteHere = () => { const k = keyHere(), n = k && A.NOTES[k]; return n && n.x ? n : null; };

/* ---------- writing a note (Middlegames tab) ---------- */
let edKey = null;
export function noteEditorHtml() {
  edKey = keyHere(); const n = edKey && A.NOTES[edKey];
  return '<div id="ntbox"><b>Your plan for this position</b> <span class="sub">(a note on the position on the board; you’ll be asked for it in Train)</span>'
    + '<textarea id="ntx" rows="3" class="inp" placeholder="e.g. Minority attack: b4–b5, then pressure on c6.">' + esc((n && n.x) || '') + '</textarea>'
    + '<div class="row"><button id="ntsave" class="p" style="padding:3px 12px;min-height:0">Save note</button><span class="sub" id="ntst"></span></div></div>';
}
/** The board moved: show that position's note (unless you're typing in the box). */
export function noteFollow() {
  const box = $('#ntbox'); if (!box || keyHere() === edKey) return;
  if (document.activeElement === $('#ntx') && $('#ntx').value.trim() !== (((A.NOTES[edKey] || {}).x) || '')) return;
  box.outerHTML = noteEditorHtml();
}
document.addEventListener('click', e => {
  if (!e.target.closest('#ntsave') || !A.cur) return;
  const k = edKey || keyHere(), x = $('#ntx').value;
  setNote(A.NOTES, k, { x, f: A.cur.pos[A.mi], s: A.cur.side || 'w', n: A.cur.name });
  saveNotes(); show(); // shows the note with the moves
  $('#ntst').textContent = x.trim() ? 'Saved.' : 'Note removed.';
  notesChanged(true);
});
let onChange = [];
/** Call f when notes change (saved here or arrived from another device). */
export const onNotes = f => onChange.push(f);
export function notesChanged(here) { if (!here) noteFollowForce(); onChange.forEach(f => f()); secRefresh(); }
function noteFollowForce() { const box = $('#ntbox'); if (box && document.activeElement !== $('#ntx')) box.outerHTML = noteEditorHtml(); }

/* ---------- what's the plan? (Train) ---------- */
let R = null; // {queue, it, n, shown, done}
const ids = () => planNotes(A.NOTES).filter(p => p.f);
export const planCounts = () => summary(A.cards, ids().map(p => p.id));
export function planHtml() {
  if (R && A.planCard !== R) R = null; // the board went back to the line meanwhile
  return '<div id="pn"' + (R ? ' class="on"' : '') + '>' + planInner() + '</div>';
}
function planInner() {
  if (R) {
    const it = R.it;
    return '<div class="row"><b>What’s the plan?</b><span class="sub">' + (R.queue.length ? R.queue.length + ' more due' : 'last one due') + '</span></div>'
      + '<div class="sub" style="margin:6px 0">' + esc(it.n || '') + ' · you’re ' + (it.s === 'b' ? 'Black' : 'White') + '. Think of your plan here, then check your note.</div>'
      + (R.shown ? '<div class="pnx">' + esc(it.x).replace(/\n/g, '<br>') + '</div>' : '')
      + '<div class="row">' + (R.done ? '<button id="pnnext" class="p">Next</button>'
        : R.shown ? '<button id="pnok" class="p">✓ I knew it</button><button id="pnno">✗ Not quite</button>' : '<button id="pnshow" class="p">Show my plan</button>')
      + lichessLink() + '<button id="pnstop">Stop</button></div>';
  }
  const s = planCounts();
  if (!s.all) return '<div class="sub" style="margin-top:8px">Middlegame plans: none yet. Write one on a position in the Middlegames tab (Repertoire).</div>';
  return '<div class="secr"><div><b>Middlegame plans</b><div class="sub">' + (s.due + s.new) + ' due of ' + s.all + '</div></div>'
    + '<button id="pngo" style="padding:4px 12px;min-height:0"' + (s.due + s.new ? '' : ' disabled') + '>Review</button></div>';
}
function render() { const old = $('#pn'); if (old) old.outerHTML = planHtml(); else if ($('#train')) $('#train').insertAdjacentHTML('beforeend', planHtml()); }
export function startPlans() {
  const ps = ids(), by = new Map(ps.map(p => [p.id, p])), q = dueList(A.cards, ps.map(p => p.id)).map(id => by.get(id));
  if (!q.length) return;
  clearTimeout(PR.t); PR.wait = false;
  R = { queue: q, n: 0 }; next();
}
function next() {
  if (!R.queue.length) { stopPlans(); return; }
  R.it = R.queue.shift(); R.n++; R.shown = false; R.done = false; R.t0 = Date.now();
  A.planCard = R; A.preview = R; document.body.classList.add('puzzle');
  A.flip = R.it.s === 'b'; drawBoard(R.it.f, null); drawArrows('');
  render();
}
export function stopPlans() {
  R = null; A.planCard = null; document.body.classList.remove('puzzle');
  if (A.cur) { show(); prStep(); } else A.preview = false;
  render();
}
function grade(ok) {
  (ok ? recordRight : recordWrong)(A.cards, R.it.id); clearTimeout(A.et); A.et = setTimeout(saveCards, 500);
  R.done = true; measure('plan', Date.now() - R.t0); render();
}
$('#train').addEventListener('click', e => {
  if (e.target.closest('#pngo')) startPlans();
  else if (!R) return;
  else if (e.target.closest('#pnstop')) stopPlans();
  else if (e.target.closest('#pnshow')) { R.shown = true; render(); }
  else if (e.target.closest('#pnok')) grade(true);
  else if (e.target.closest('#pnno')) grade(false);
  else if (e.target.closest('#pnnext')) next();
});
