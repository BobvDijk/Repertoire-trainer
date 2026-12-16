// Progress overview.
import { $, S, esc, save } from './dom.js';
import { A } from './state.js';
import { TC } from './tree.js';
import { applyMode } from './practice.js';
import { jumpTo, setAnchor, setPool } from './player.js';
import { moveLabel, pathText, posKeys } from '../position.js';
import { progressStats, weakMoves } from '../stats.js';

/* ---------- progress overview ---------- */
const pct = (n, all) => all ? Math.round(100 * n / all) : 0;
function statBar(c) {
  return '<div class="sbar" title="' + c.known + ' known, ' + c.learning + ' learning, ' + c.due + ' due, ' + c.new + ' new"><i class="k" style="width:' + pct(c.known, c.all) + '%"></i><i class="l" style="width:' + pct(c.learning, c.all) + '%"></i><i class="d" style="width:' + pct(c.due, c.all) + '%"></i></div>';
}
export function renderStats() {
  if (!A.lines.length) { $('#stats').innerHTML = '<div class="sub">Load a repertoire first.</div>'; return; }
  const s = progressStats(A.lines, A.chapters, A.edges), t = s.total;
  A.WEAK = weakMoves(A.lines, A.edges, 10);
  const small = 'style="padding:3px 12px;min-height:0;font-size:13px"';
  $('#stats').innerHTML = '<div><b>Your moves:</b> ' + t.known + ' known \u00b7 ' + t.learning + ' learning \u00b7 ' + t.due + ' due \u00b7 ' + t.new + ' new <span class="sub">(of ' + t.all + ')</span></div>' + statBar(t)
    + '<div class="sub" style="margin:4px 0 10px"><span class="sk"></span> known <span class="sl"></span> learning <span class="sd"></span> due now <span class="sn"></span> new</div>'
    + s.chapters.map(c => '<div class="srow"><div class="sname">' + esc(c.name) + '<div class="sub">' + c.known + ' known \u00b7 ' + c.learning + ' learning \u00b7 ' + c.due + ' due \u00b7 ' + c.new + ' new</div>' + statBar(c) + '</div><button data-pc="' + c.ci + '" ' + small + '>Practise</button></div>').join('')
    + '<h4>Weakest moves</h4>' + (A.WEAK.length ? A.WEAK.map((w, x) => '<div class="srow"><div class="sname"><b>' + moveLabel(w.l, w.i, w.l.mv[w.i].san) + '</b> \u00b7 wrong ' + w.misses + '\u00d7<div class="sub">after ' + pathText(w.l, w.i - 1) + '</div></div><button data-wk="' + x + '" ' + small + '>Practise</button></div>').join('')
      : '<div class="sub">No mistakes yet. Moves you get wrong in practice, or in your Lichess games, show up here.</div>');
}
function practise() { S.mode = 'practice'; $('#mode').value = 'practice'; save(); applyMode(); }
$('#stats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pc !== undefined) { practise(); $('#chap').value = b.dataset.pc; setPool(+b.dataset.pc); return; }
  const w = A.WEAK[+b.dataset.wk]; if (!w) return;
  practise(); $('#chap').value = '-1'; setPool(-1); setAnchor(w.l, w.i - 1); // the lines through that position
};
$('#tcol').onclick = () => { $('#tree').querySelectorAll('.tn').forEach(n => { if (n.querySelector(':scope>.tb')) { n.classList.add('col'); TC.add(n.dataset.r); n.querySelector(':scope>.tr1>.tg').textContent = '+'; } }); };
$('#texp').onclick = () => { TC.clear(); $('#tree').querySelectorAll('.tn.col').forEach(n => { n.classList.remove('col'); n.querySelector(':scope>.tr1>.tg').textContent = '−'; }); };
$('#tree').onclick = e => {
  const g = e.target.closest('.tg');
  if (g) { const n = g.closest('.tn'), c = n.classList.toggle('col'); g.textContent = c ? '+' : '−'; c ? TC.add(n.dataset.r) : TC.delete(n.dataset.r); return; }
  const c = e.target.closest('.tm,.tr'); if (!c) return;
  const sd = c.closest('.tn0').dataset.s, k = c.dataset.k, l = A.lines.find(l => (l.side || '') === sd && posKeys(l).includes(k)); if (!l) return;
  jumpTo(l, posKeys(l).indexOf(k));
};
