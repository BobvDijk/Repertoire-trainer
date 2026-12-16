// The repertoire tree and the tabs.
import { $ } from './dom.js';
import { A } from './state.js';
import { TX } from './repertoire.js';
import { base } from './player.js';
import { buildGraph, posKeys, spanTree } from '../position.js';
import { renderBook } from './book.js';
import { renderStats } from './stats.js';
import { renderMid } from './middlegames.js';

/* ---------- repertoire tree ---------- */
 export const TC = new Set();
function trLab(n, r, force) { const d = n.d - 1 + (r.black ? 1 : 0), w = d % 2 === 0, num = r.num + Math.floor(d / 2); return w ? num + '.' + n.san : (force ? num + '…' : '') + n.san; }
function trRow(n, r) {
  const run = [n]; let last = n;
  while (last.kids.length === 1 && !last.refs.length) { last = last.kids[0]; run.push(last); }
  const id = r.sd + ':' + n.key, col = TC.has(id), kids = last.kids.length > 0;
  const chips = run.map((x, i) => '<span class="tm" data-k="' + x.key + '">' + trLab(x, r, i === 0) + '</span>').join(' ')
    + (last.refs.length ? ' (' + last.refs.map(f => '<span class="tr" data-k="' + f.key + '">' + trLab(f, r, true) + ' →</span>').join(', ') + ')' : '');
  return '<div class="tn' + (col ? ' col' : '') + '" data-r="' + id + '"><div class="tr1">' + (kids ? '<span class="tg">' + (col ? '+' : '−') + '</span>' : '<span class="tg0"></span>') + '<div class="tmv">' + chips + '</div></div>'
    + (kids ? '<div class="tb">' + last.kids.map(c => trRow(c, r)).join('') + '</div>' : '') + '</div>';
}
function buildTree() {
  const by = {}; base().forEach(l => { (by[l.side || ''] = by[l.side || ''] || []).push(l); }); let h = '';
  for (const sd of Object.keys(by)) {
    const roots = buildGraph(by[sd], sd);
    h += '<div class="tn0" data-s="' + sd + '"><div class="sub" style="margin:4px 0"><b>' + (sd === 'b' ? '⚫ Black' : sd === 'w' ? '⚪ White' : 'Repertoire') + '</b></div>';
    roots.forEach((r, rk) => { const root = spanTree(r.g, rk); h += root.kids.map(c => trRow(c, r)).join(''); });
    h += '</div>';
  }
  $('#tree').innerHTML = h || '<div class="sub">No lines loaded.</div>';
}
export function treeSync() {
  const sig = [A.baseCi, A.lines.length, TX.w.length, TX.b.length].join('|');
  if (sig !== A.TSIG) { A.TSIG = sig; buildTree(); }
  const t = $('#tree'); t.querySelectorAll('.tm.on').forEach(x => x.classList.remove('on'));
  const el = t.querySelector('.tm[data-k="' + posKeys(A.cur)[A.mi] + '"]'); if (!el) return;
  for (let n = el.closest('.tn'); n; n = n.parentElement.closest('.tn')) { if (n.classList.contains('col')) { n.classList.remove('col'); TC.delete(n.dataset.r); const g = n.querySelector(':scope>.tr1>.tg'); if (g) g.textContent = '−'; } }
  el.classList.add('on');
  const sc = t.scrollHeight > t.clientHeight + 2 ? t : t.parentElement, a = el.getBoundingClientRect(), b = sc.getBoundingClientRect(), top = b.top + (sc === t ? 0 : ($('.ctl') ? $('.ctl').offsetHeight : 0));
  if (a.top < top || a.bottom > b.bottom) sc.scrollTop += a.top - top - (b.bottom - top) / 3;
}
export function setTab(t) {
  A.TAB = t; A.TT = t === 'tree';
  $('#mv').classList.toggle('hide', t !== 'moves'); $('#tree').classList.toggle('hide', !A.TT); $('#stats').classList.toggle('hide', t !== 'progress'); $('#book').classList.toggle('hide', t !== 'book'); $('#mid').classList.toggle('hide', t !== 'mid');
  $('#tabm').classList.toggle('p', t === 'moves'); $('#tabt').classList.toggle('p', A.TT); $('#tabp').classList.toggle('p', t === 'progress'); $('#tabb').classList.toggle('p', t === 'book'); $('#tabg').classList.toggle('p', t === 'mid');
  $('#tcol').classList.toggle('hide', !A.TT); $('#texp').classList.toggle('hide', !A.TT);
  if (A.TT) { A.TSIG = ''; treeSync(); }
  if (t === 'progress') renderStats();
  if (t === 'book') renderBook();
  if (t === 'mid') renderMid();
}
$('#tabm').onclick = () => setTab('moves'); $('#tabt').onclick = () => setTab('tree'); $('#tabp').onclick = () => setTab('progress'); $('#tabb').onclick = () => setTab('book'); $('#tabg').onclick = () => setTab('mid');
