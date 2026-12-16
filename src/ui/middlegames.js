// Middlegame tab: where your repertoire's lines end, grouped by pawn structure or by chapter.
// Tap a position to go there (then Book shows what's played next, ⚖ Evaluate what the engine thinks).
import { $, S, esc, save } from './dom.js';
import { A } from './state.js';
import { jumpTo } from './player.js';
import { posKeys, pathText } from '../position.js';
import { lineEnds } from '../structure.js';
import { noteEditorHtml, onNotes } from './notes.js';
import './playout.js';
import { MAIA_BOTS, lichessChallengeUrl } from '../review.js';

let groups = [];
const open = new Set(); // groups opened (by name)

export function renderMid() {
  const el = $('#mid'); if (!el) return;
  if (!A.lines.length) { el.innerHTML = '<div class="sub">Load a repertoire first.</div>'; return; }
  const by = S.midby === 'chapter' ? 'chapter' : 'structure', side = S.midside || '';
  el.innerHTML = (A.cur ? noteEditorHtml() + '<div class="row" style="margin-top:6px"><button id="pogo">♟ Play it out vs Stockfish</button><span class="sub">from the position on the board, as ' + (A.cur.side === 'b' ? 'Black' : 'White') + '</span></div>'
    + '<div class="row" style="margin-top:6px"><span>Or challenge a <b>Maia</b> bot on Lichess (human-like):</span>'
    + MAIA_BOTS.map(([b, r]) => '<a class="btn maia" data-bot="' + b + '" href="https://lichess.org/@/' + b + '" target="_blank" rel="noopener">' + b + ' <span class="sub">~' + r + '</span></a>').join('') + '</div>' : '') + '<div id="midl">' + listHtml(by, side) + '</div>';
}
function listHtml(by, side) {
  const lines = A.lines.filter(l => !side || (l.side || 'w') === side);
  groups = lineEnds(lines, (l, i) => posKeys(l)[i], by, g => A.chapters[g] ? A.chapters[g].name : 'Chapter ' + (g + 1));
  const ends = groups.reduce((n, g) => n + g.ends.length, 0);
  const sel = (id, v, opts) => '<select id="' + id + '" style="padding:3px 8px;min-height:0;font-size:13px">' + opts.map(([k, t]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  return '<div class="row" style="margin:8px 0 6px">' + sel('midby', by, [['structure', 'By pawn structure'], ['chapter', 'By chapter']])
    + sel('midside', side, [['', 'Both colours'], ['w', '⚪ White'], ['b', '⚫ Black']]) + '</div>'
    + '<div class="sub">Your lines end in ' + ends + ' different position' + (ends === 1 ? '' : 's') + '. Tap one to go there; the Book tab shows what’s played next, and master games (Masters).</div>'
    + groups.map((g, gi) => '<details class="midg" data-g="' + gi + '"' + (open.has(g.name) ? ' open' : '') + '><summary><b>' + esc(g.name) + '</b> <span class="sub">' + g.ends.length + '</span></summary>'
      + g.ends.map((e, ei) => '<div class="midr" data-g="' + gi + '" data-e="' + ei + '"><span class="sub">' + esc(A.chapters[e.l.g] ? A.chapters[e.l.g].name : '') + (e.n > 1 ? ' · ' + e.n + ' lines' : '') + '</span><div class="midp">' + esc(pathText(e.l, e.l.n)) + '</div>'
        + (A.NOTES[e.key] && A.NOTES[e.key].x ? '<div class="midn">📝 ' + esc(A.NOTES[e.key].x) + '</div>' : '') + '</div>').join('')
      + '</details>').join('');
}
const by = () => S.midby === 'chapter' ? 'chapter' : 'structure';
onNotes(() => { const l = $('#midl'); if (l && A.TAB === 'mid') l.innerHTML = listHtml(by(), S.midside || ''); });
$('#mid').addEventListener('toggle', e => { const d = e.target.closest('.midg'); if (!d) return; const n = groups[+d.dataset.g].name; d.open ? open.add(n) : open.delete(n); }, true);
$('#mid').onchange = e => { if (e.target.id === 'midby' || e.target.id === 'midside') { S[e.target.id] = e.target.value; save(); $('#midl').innerHTML = listHtml(by(), S.midside || ''); } };
$('#mid').onclick = e => {
  const mb = e.target.closest('a.maia');
  if (mb) { if (A.cur) mb.href = lichessChallengeUrl(mb.dataset.bot, A.cur.pos[A.mi], A.cur.side); return; } // the position on the board now
  const r = e.target.closest('.midr'); if (!r) return;
  const x = groups[+r.dataset.g].ends[+r.dataset.e]; if (x) jumpTo(x.l, x.l.n);
  for (const m of $('#mid').querySelectorAll('.midr.on')) m.classList.remove('on');
  r.classList.add('on');
};
