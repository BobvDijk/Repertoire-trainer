// Lichess game review (one or more accounts) and the mistake quiz.
import { $, esc, load, saveCards, store } from './dom.js';
import { A } from './state.js';
import { FIRST_FETCH, addAccount, capReviewed, fetchMax, gameKey, lichessGamesUrl, mergeGames, migrateReview, parseLichessGames, removeAccount, shouldAutoCheck, summarize, toReview } from '../review.js';
import * as Q from '../quiz.js';
import { drawArrows, jumpTo, setPlay, setPool, show } from './player.js';
import { lineThrough, posKeys } from '../position.js';
import { recordGameMistake } from '../smart.js';
import { renderStats } from './stats.js';
import { repFor } from './repertoire.js';
import { repertoireMoveKeys } from '../stats.js';
import { renderMistakes } from './mistakes.js';

/* ---------- Lichess game review (one or more accounts) ---------- */
// accs: [{u, last}] (last = newest game time fetched for that account); games are tagged with
// their account (g.a, lowercase). REV: keys of games already reviewed (the review only shows the rest);
// af: account filter ('' = all accounts).
export const RV = { accs: [], games: [], checked: 0, reviewed: [], af: '', res: null, busy: false, ...migrateReview(load('rp-lichess', {})) };
export const REV = new Set(RV.reviewed);
export const FED = new Set(RV.fed || []); // games whose mistakes were already added to practice
export const rvStore = () => store('rp-lichess', { accs: RV.accs, games: RV.games, checked: RV.checked, reviewed: capReviewed([...REV]), fed: capReviewed([...FED]), af: RV.af });
const rvSave = () => { rvStore(); A.syncDirty('state'); };
const accName = a => (RV.accs.find(x => x.u.toLowerCase() === a) || { u: a }).u;

const smallBtn = (id, t, p) => '<button id="' + id + '"' + (p ? ' class="p"' : '') + ' style="padding:3px 12px;min-height:0;font-size:13px;margin-left:6px">' + t + '</button>';
function markReviewed(keys) { let n = 0; for (const k of keys) if (!REV.has(k)) { REV.add(k); n++; } if (n) rvSave(); return n; }
function rvAccounts() {
  $('#rvaccs').innerHTML = RV.accs.map(x => '<span class="acc">' + esc(x.u) + ' <button data-u="' + esc(x.u) + '" title="Remove this account">' + (A.accArm === x.u ? 'Remove?' : '×') + '</button></span>').join('')
    + (RV.accs.length ? '<button id="rvplus" style="padding:3px 12px;min-height:0;font-size:13px">+ Add account</button>' : '');
  // the username box is only needed to link an account
  $('#rvaddrow').classList.toggle('hide', RV.accs.length > 0 && !A.addOpen);
  $('#rvfilt').classList.toggle('hide', !RV.games.length);
  if (!RV.accs.some(x => x.u.toLowerCase() === RV.af)) RV.af = '';
  $('#rva').classList.toggle('hide', RV.accs.length < 2);
  $('#rva').innerHTML = '<option value="">All accounts</option>' + RV.accs.map(x => '<option value="' + esc(x.u.toLowerCase()) + '">' + esc(x.u) + '</option>').join('');
  $('#rva').value = RV.af;
}
export function rvRender() {
  rvAccounts();
  const out = $('#rvout'), cf = $('#rvc').value;
  if (!RV.accs.length) { out.innerHTML = '<div class="sub">Add your Lichess username to review your games against your repertoire.</div>'; RV.res = null; $('#rvnew').textContent = ''; return; }
  if (!A.lines.length) { out.innerHTML = '<div class="sub">Load a repertoire to review your games against it.</div>'; RV.res = null; return; }
  // Games with nothing to review (stayed in the repertoire, or never reached it) count as reviewed.
  const pend = toReview(RV.games, REV), ps = summarize(pend, repFor);
  const issue = new Set(['dev', 'opp', 'end'].flatMap(t => ps.rows[t].flatMap(o => o.ids)));
  markReviewed(pend.filter(g => !issue.has(gameKey(g))).map(gameKey));
  // Where you left your repertoire in a game, the repertoire move becomes due in practice (once per game).
  let fed = 0;
  for (const o of ps.rows.dev) {
    const fresh = o.ids.filter(k => !FED.has(k));
    if (!fresh.length) continue;
    for (const k of repertoireMoveKeys(A.lines.filter(l => l.side === o.c), o.r.key, o.r.exp)) { recordGameMistake(A.cards, k); fed++; }
    fresh.forEach(k => FED.add(k));
  }
  if (fed) {
    saveCards(); rvSave(); if (A.TAB === 'progress') renderStats();
    const st = $('#rvst'); // added to the status line, after e.g. "Linked Bob · 20 games fetched."
    st.textContent = (st.textContent ? st.textContent + ' ' : '') + fed + (fed > 1 ? ' moves' : ' move') + ' from your games added to practice.';
  }
  $('#rvnew').textContent = issue.size ? ' · ' + issue.size + ' to review' : '';
  // only games still to review (no list of older games)
  const G = pend.filter(g => issue.has(gameKey(g))).filter(g => (!cf || g.c === cf) && (!RV.af || g.a === RV.af));
  if (!G.length) {
    out.innerHTML = '<div class="sub">' + (RV.games.length && (cf || RV.af) && issue.size ? 'Nothing to review for this selection.' : 'Nothing to review — you’re all caught up.') + '</div>';
    RV.res = null; return;
  }
  const { rows } = summarize(G, repFor); RV.res = rows;
  const who = o => RV.accs.length > 1 ? ' · ' + esc(accName(o.a)) : '';
  const sec = (t, title, f) => {
    const a = rows[t];
    if (!a.length) return '';
    return '<h4>' + title + ' (' + a.reduce((n, o) => n + o.n, 0) + ')</h4>' + (a.map((o, i) =>
      '<div class="rvr" data-t="' + t + '" data-i="' + i + '"><div>' + f(o) + '</div><div class="sub">' + o.txt + ' · ×' + o.n + ' (W' + o.w + ' D' + o.d + ' L' + o.l + ')' + who(o) + ' · <a href="https://lichess.org/' + o.id + '/' + (o.c === 'w' ? 'white' : 'black') + '" target="_blank" rel="noopener">game</a></div></div>').join('') || '<div class="sub">None — nice.</div>');
  };
  out.innerHTML = '<div class="sub">' + G.length + ' game' + (G.length > 1 ? 's' : '') + ' to review' + smallBtn('rvmark', 'Mark all as reviewed') + '</div>'
    + sec('dev', '⚠ You left your repertoire' + (rows.dev.length ? smallBtn('qzgo', 'Quiz me', true) : ''), o => 'You played <b>' + o.r.san + '</b> instead of ' + (o.r.exp.join(', ') || '—'))
    + sec('opp', '↪ Opponent left your line early', o => 'They played <b>' + o.r.san + '</b>, which your repertoire doesn’t cover')
    + sec('end', '✓ You got to the end of a line', o => 'Line finished, then ' + (o.r.mine ? 'you' : 'they') + ' played <b>' + o.r.san + '</b>');
}
// Fetch new games for the given accounts, one request at a time (Lichess asks apps not to run
// several at once): the last 20 for a newly linked account, everything new since the last check
// after that. auto = quiet check when the app or the review is opened.
export async function rvFetch(auto, only) {
  const st = $('#rvst'), accs = only ? RV.accs.filter(x => x.u === only) : RV.accs;
  if (!accs.length || RV.busy) return;
  if (auto && !shouldAutoCheck({ user: accs.length, online: navigator.onLine, lastCheck: RV.checked })) return;
  RV.busy = true; st.textContent = auto ? 'Checking Lichess for new games…' : 'Getting your last ' + FIRST_FETCH + ' games…';
  const per = [], errs = [];
  let added = 0;
  try {
    for (const acc of accs) {
      try {
        const r = await fetch(lichessGamesUrl(acc.u, fetchMax(acc), acc.last), { headers: { Accept: 'application/x-ndjson' } });
        if (!r.ok) throw new Error(r.status === 404 ? 'user not found' : r.status === 429 ? 'Lichess asks to wait a minute (rate limit)' : 'Lichess answered ' + r.status);
        const { games: add, last } = parseLichessGames(await r.text(), acc.u, acc.last);
        const have = new Set(RV.games.map(gameKey)), fresh = add.filter(g => !have.has(gameKey(g))).length;
        acc.last = last; RV.games = mergeGames(RV.games, add); added += fresh;
        per.push(acc.u + ': ' + fresh);
      } catch (e) { errs.push({ u: acc.u, msg: e.message }); }
    }
    if (!errs.length || per.length) RV.checked = Date.now();
    rvSave();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let msg = only ? 'Linked ' + only + ' · ' + added + ' game' + (added === 1 ? '' : 's') + ' fetched.'
      : (added ? added + ' new game' + (added > 1 ? 's' : '') + (accs.length > 1 ? ' (' + per.join(', ') + ')' : '') : 'No new games') + ' · checked ' + time;
    if (errs.length) msg += ' ' + errs.map(e => (accs.length > 1 ? e.u + ': ' : '') + e.msg).join('; ') + '.' + (navigator.onLine === false ? ' (you are offline)' : '');
    st.textContent = msg;
    rvRender(); renderMistakes();
    return errs;
  } finally { RV.busy = false; }
}
async function rvAdd() {
  const inp = $('#rvu'), u = inp.value.trim(), st = $('#rvst');
  if (!u) return;
  const next = addAccount(RV.accs, u);
  if (!next) { st.textContent = u + ' is already linked.'; return; }
  RV.accs = next; rvSave(); rvAccounts();
  const errs = await rvFetch(false, u) || [];
  if (errs.some(e => e.msg === 'user not found')) {   // don't keep a username Lichess doesn't know
    Object.assign(RV, removeAccount(RV, u)); rvSave(); rvRender();
    st.textContent = 'Lichess has no user called “' + u + '”.';
    return;
  }
  inp.value = ''; A.addOpen = false; rvAccounts();
}
$('#rvadd').onclick = rvAdd;
$('#rvu').addEventListener('keydown', e => { if (e.key === 'Enter') rvAdd(); });
$('#rvc').onchange = rvRender;
$('#rva').onchange = e => { RV.af = e.target.value; rvSave(); rvRender(); };
$('#rvaccs').onclick = e => {
  if (e.target.closest('#rvplus')) { A.addOpen = !A.addOpen; rvAccounts(); if (A.addOpen) $('#rvu').focus(); return; }
  const b = e.target.closest('button[data-u]'); if (!b) return;
  const u = b.dataset.u;
  if (A.accArm !== u) { A.accArm = u; rvAccounts(); clearTimeout(rvAccounts.t); rvAccounts.t = setTimeout(() => { A.accArm = null; rvAccounts(); }, 4000); return; }
  A.accArm = null; clearTimeout(rvAccounts.t);
  Object.assign(RV, removeAccount(RV, u)); rvSave(); rvRender();
  $('#rvst').textContent = 'Removed ' + u + ' and its games.';
};
$('#rv').addEventListener('toggle', () => { if ($('#rv').open) { rvRender(); rvFetch(true); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rvFetch(true); });
$('#rvout').onclick = e => {
  if (e.target.closest('a')) return;
  if (e.target.closest('#rvmark')) { if (RV.res) markReviewed(['dev', 'opp', 'end'].flatMap(t => RV.res[t].flatMap(o => o.ids))); rvRender(); return; }
  if (e.target.closest('#qzgo')) { if (RV.res && RV.res.dev.length) qzStart(RV.res.dev, 0); return; }
  const r = e.target.closest('.rvr'); if (!r || !RV.res) return;
  const o = RV.res[r.dataset.t][+r.dataset.i]; if (!o) return;
  if (r.dataset.t === 'dev') { qzStart(RV.res.dev, +r.dataset.i); return; }
  // looking at the position counts as reviewing it; the row disappears the next time the list is drawn
  markReviewed(o.ids); r.classList.add('done');
  const l = lineThrough(A.lines, o.r.key); if (!l) return;
  if (A.playing) setPlay(false);
  if (A.baseCi >= 0 && l.g !== A.baseCi) { $('#chap').value = '-1'; setPool(-1); }
  jumpTo(l, posKeys(l).indexOf(o.r.key));
  A.flip = o.c === 'b'; show(); drawArrows((o.r.mine ? 'R' : 'Y') + o.r.from + o.r.to);
};

/* ---------- mistake quiz ---------- */
// Bring the quiz card into view. On phones the side panel scrolls on its own and the quiz
// card sits at its top, so starting the quiz from the review list left it off-screen.
function qzReveal() {
  const panel = $('#player > div:last-child');
  if (panel && panel.scrollHeight > panel.clientHeight + 1) panel.scrollTop = 0;
  else $('#qz').scrollIntoView({ block: 'nearest' });
}
function qzStart(list, i) { A.QZ = Q.createQuiz(list, i); document.body.classList.add('quizon'); qzShow(); }
function qzShow() {
  while (A.QZ.o && !lineThrough(A.lines, A.QZ.o.r.key, A.QZ.o.c)) A.QZ.o = A.QZ.list[++A.QZ.i] || null;
  const o = A.QZ.o; if (!o) { qzEnd(); return; }
  const l = lineThrough(A.lines, o.r.key, o.c);
  A.QZ.done = false; A.QZ.tries = 0; if (A.playing) setPlay(false);
  if (A.baseCi >= 0) { $('#chap').value = '-1'; setPool(-1); }
  jumpTo(l, posKeys(l).indexOf(o.r.key)); A.flip = o.c === 'b'; show();
  document.body.classList.add('quizq'); $('#qz').classList.remove('hide'); $('#qzs').textContent = Q.scoreText(A.QZ);
  $('#qzm').textContent = Q.promptText(o);
  $('#qznext').classList.add('hide'); $('#qzshow').classList.remove('hide');
  qzReveal();
}
export function qzDone(good) {
  Q.finish(A.QZ, good); markReviewed(A.QZ.o.ids || []); $('#qzs').textContent = Q.scoreText(A.QZ); document.body.classList.remove('quizq');
  $('#qzm').textContent = Q.resultText(A.QZ.o, good, A.QZ.tries);
  $('#qzshow').classList.add('hide'); $('#qznext').textContent = A.QZ.i + 1 < A.QZ.list.length ? 'Next' : 'Finish'; $('#qznext').classList.remove('hide');
  qzReveal();
}
function qzAnswer() { if (!A.QZ || !A.QZ.on || A.QZ.done) return; qzDone(false); drawArrows(Q.answerArrows(A.QZ.o)); }
function qzEnd() { document.body.classList.remove('quizq'); A.QZ.on = false; $('#qzm').textContent = 'Quiz finished: ' + A.QZ.good + ' of ' + A.QZ.seen + ' correct.'; $('#qzshow').classList.add('hide'); $('#qznext').classList.add('hide'); qzReveal(); }
function qzExit() {
  if (A.QZ) A.QZ.on = false;
  document.body.classList.remove('quizq', 'quizon'); $('#qz').classList.add('hide');
  rvRender(); $('#rv').open = true; $('#rvout').scrollIntoView({ block: 'start' }); // back to the review list
}
$('#qzshow').onclick = qzAnswer; $('#qznext').onclick = () => { Q.advance(A.QZ); qzShow(); }; $('#qzexit').onclick = qzExit;
