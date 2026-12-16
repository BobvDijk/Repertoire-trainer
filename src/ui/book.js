// Opening book (Lichess opening explorer) and Build from here.
import { $, esc, load, store } from './dom.js';
import { A } from './state.js';
import { MIN_SHARE, RATING_BUCKETS, bucketFor, commonReplies, explorerUrl, parseExplorer, ratingFromUser, shortCount } from '../book.js';
import { RV } from './games.js';
import { THRESHOLDS, buildCoverage, sanPath } from '../build.js';
import { addPaths, addToRepertoire, addedNote, rebuildAt } from './repertoire.js';
import { jumpTo } from './player.js';
import { lineThrough, posKey, posKeys, stripCheck } from '../position.js';
import { myPly, practicing } from './practice.js';

/* ---------- opening book (Lichess opening explorer) ---------- */
// src: 'lichess' (players rated `rating` and up, blitz/rapid/classical) or 'masters'.
// token: a Lichess API token, only if the explorer asks for a login; kept on this device only.
const BK = { src: 'lichess', rating: 1600, token: '', cover: 200, ...load('rp-book', {}) };
const saveBK = () => store('rp-book', { src: BK.src, rating: BK.rating, token: BK.token, cover: BK.cover });
const BOOKC = new Map(); // url -> explorer answer (for this session)
export const bookSoon = () => { clearTimeout(A.bookT); A.bookT = setTimeout(renderBook, 250); };
async function fetchBook(url) {
  const r = await fetch(url, { headers: BK.token ? { Authorization: 'Bearer ' + BK.token } : {} });
  if (r.status === 401 || r.status === 403) { const e = new Error('Lichess asks for a login'); e.login = true; throw e; }
  if (r.status === 429) throw new Error('Lichess asks to wait a minute (rate limit)');
  if (!r.ok) throw new Error('Lichess answered ' + r.status);
  return r.json();
}
const pctTxt = x => Math.round(100 * x) + '%';
export async function renderBook() {
  const el = $('#book');
  if (!A.cur || A.TAB !== 'book') return;
  const L = A.cur, at = A.mi, fen = L.pos[at], here = () => A.cur === L && A.mi === at && A.TAB === 'book';
  const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
  el.innerHTML = '<div class="row" style="gap:6px"><button id="bksrc" data-v="lichess" class="' + (BK.src === 'lichess' ? 'p' : '') + '" ' + small + '>Lichess players</button><button id="bksrc2" data-v="masters" class="' + (BK.src === 'masters' ? 'p' : '') + '" ' + small + '>Masters</button>'
    + (BK.src === 'lichess' ? '<select id="bkrating" ' + small + '>' + RATING_BUCKETS.map(b => '<option value="' + b + '"' + (b === bucketFor(BK.rating) ? ' selected' : '') + '>' + (b ? 'rated ' + b + '+' : 'all ratings') + '</option>').join('') + '</select>'
      + (RV.accs.length ? '<button id="bkme" ' + small + '>Use my Lichess rating</button>' : '') : '') + '</div>'
    + '<div id="bkbody" class="sub" style="margin-top:8px">' + (A.playing ? 'Pause to see the book for this position.' : 'Loading…') + '</div>';
  if (A.playing) return;
  const url = explorerUrl(BK.src, fen, { rating: BK.rating });
  let data = BOOKC.get(url);
  if (!data) {
    try { data = await fetchBook(url); BOOKC.set(url, data); }
    catch (e) {
      if (!here()) return;
      $('#bkbody').innerHTML = e.login
        ? 'The Lichess opening explorer asks for a Lichess login. <a href="https://lichess.org/account/oauth/token/create?description=Repertoire%20Trainer" target="_blank" rel="noopener">Create a token on Lichess</a> (no permissions needed) and paste it here:'
          + '<div class="row" style="margin-top:6px"><input id="bktok" class="inp" placeholder="lip_…" autocomplete="off"><button id="bksave" class="p">Save</button></div>'
        : 'Could not load the book: ' + esc(e.message) + (navigator.onLine === false ? ' (you are offline)' : '') + '.';
      return;
    }
  }
  if (!here()) return;
  const p = parseExplorer(data, L.side), mine = myPly(L, at + 1), K = posKeys(L)[at];
  // moves your repertoire already has here
  const have = new Set(A.lines.filter(l => l.side === L.side).map(l => { const j = posKeys(l).indexOf(K); return j >= 0 && j < l.n ? stripCheck(l.mv[j + 1].san) : null; }).filter(Boolean));
  const inRep = m => have.has(stripCheck(m.san));
  const common = mine ? [] : commonReplies(p.moves).filter(m => !inRep(m));
  A.BOOK = { L, at, p, common };
  $('#bkbody').innerHTML = (p.opening ? '<div class="bkop">' + esc(p.opening) + '</div>' : '')
    + (!p.total ? 'No games with this position in this database.'
      : '<div>' + shortCount(p.total) + ' games · ' + (mine ? 'your move: tap one to add it to your repertoire' : 'their move: tap one to add it, or add the common replies') + '</div>'
        + (common.length ? '<button id="bkcommon" class="p" style="padding:3px 10px;min-height:0;font-size:13px;margin:6px 0">Add replies played in ≥ ' + pctTxt(MIN_SHARE) + ' of games (' + common.length + ')</button>' : '')
        + p.moves.map((m, x) => '<div class="bkr" data-i="' + x + '"><b class="bks">' + esc(m.san) + (inRep(m) ? ' ✓' : '') + '</b>'
          + '<span class="bkn">' + pctTxt(m.share) + ' · ' + shortCount(m.n) + '</span>'
          + '<span class="bkbar" title="win ' + pctTxt(m.w) + ' / draw ' + pctTxt(m.d) + ' / loss ' + pctTxt(m.l) + ' for you"><i class="bw" style="width:' + pctTxt(m.w) + '"></i><i class="bd" style="width:' + pctTxt(m.d) + '"></i><i class="bl" style="width:' + pctTxt(m.l) + '"></i></span>'
          + '<span class="bkp">' + pctTxt(m.score) + '</span></div>').join('')
        + '<div class="sub" style="margin-top:4px">Bar and % are results for you (green win, grey draw, red loss). \u2713 = in your repertoire.</div>'
        + (BK.src === 'masters' && p.games.length ? '<h5 style="margin:10px 0 2px">Master games from here</h5>' + p.games.map(g => '<div class="bkg"><a href="https://lichess.org/' + esc(g.id) + '" target="_blank" rel="noopener">'
          + esc(g.white) + (g.wr ? ' (' + g.wr + ')' : '') + ' – ' + esc(g.black) + (g.br ? ' (' + g.br + ')' : '') + '</a> <span class="sub">' + g.res + (g.year ? ' · ' + g.year : '') + (g.san ? ' · played ' + esc(g.san) : '') + '</span></div>').join('') : ''))
    + '<div id="bkbuild"></div>';
  renderBuild();
}

/* ---------- build from here: cover what you'll meet, by how often it comes up ---------- */
async function bookExplorer(fen) { // Lichess players at your level and above, cached; a short pause between requests
  const url = explorerUrl('lichess', fen, { rating: BK.rating });
  let d = BOOKC.get(url);
  if (!d) { d = await fetchBook(url); BOOKC.set(url, d); await new Promise(r => setTimeout(r, 150)); }
  return d;
}
const oneIn = p => '1 in ' + Math.max(1, Math.round(1 / p)).toLocaleString() + ' games';
function renderBuild() {
  const el = $('#bkbuild'); if (!el) return;
  const small = 'style="padding:3px 10px;min-height:0;font-size:13px"';
  const b = A.BUILD || {};
  // to-dos whose position has a move of yours by now are done
  const todo = (b.todo || []).filter(t => !A.lines.some(l => l.side === A.cur.side && (j => j >= 0 && j < l.n)(posKeys(l).indexOf(posKey(t.fen)))));
  el.innerHTML = '<h4>Build from here</h4><div class="sub">Covers the opponent\u2019s replies that come up in at least <select id="bkcover" ' + small + '>'
    + THRESHOLDS.map(n => '<option value="' + n + '"' + (n === BK.cover ? ' selected' : '') + '>1 in ' + n + '</option>').join('')
    + '</select> games at your level (Lichess players, rated ' + bucketFor(BK.rating) + '+), and lists where your move is needed.</div>'
    + '<div class="row" style="margin:6px 0">' + (b.running ? '<span class="sub">' + esc(b.msg || '') + '</span><button id="bkstop" ' + small + '>Stop</button>' : '<button id="bkrun" class="p" ' + small + '>Build</button>' + (b.msg ? '<span class="sub">' + b.msg + '</span>' : '')) + '</div>'
    + (todo.length ? '<div class="sub">Your move is needed here (most likely first):</div>' + todo.map((t, x) => '<div class="bkt"><span>' + esc(sanPath(t.path, b.num, b.black)) + '</span><span class="sub">' + oneIn(t.p) + '</span><button data-go="' + x + '" ' + small + '>Go</button></div>').join('') : '');
  b.shown = todo;
}
async function runBuild() {
  const L = A.cur, at = A.mi, side = L.side;
  A.BUILD = { running: true, stop: false, msg: 'Working out how often this position comes up\u2026', todo: [] }; renderBuild();
  try {
    // the chance of reaching this position: the opponent moves that lead here, by how often they're played
    let p = 1;
    for (let i = 0; i < at && !A.BUILD.stop; i++) if (!myPly(L, i + 1)) {
      const m = parseExplorer(await bookExplorer(L.pos[i]), side).moves.find(x => stripCheck(x.san) === stripCheck(L.mv[i + 1].san));
      p *= m ? m.share : 0;
    }
    const threshold = 1 / BK.cover;
    if (p < threshold) {
      A.BUILD = { running: false, msg: 'This position comes up in fewer than 1 in ' + BK.cover + ' games, so there is nothing to build.', todo: [] };
      return renderBuild();
    }
    const rep = new Map(); // your repertoire's moves per position
    for (const l of A.lines) if (l.side === side) { const K = posKeys(l); for (let i = 0; i < l.n; i++) (rep.get(K[i]) || rep.set(K[i], new Set()).get(K[i])).add(l.mv[i + 1].san); }
    const r = await buildCoverage({
      start: { fen: L.pos[at], path: L.sans.slice(0, at), p }, side, threshold,
      explorer: async f => parseExplorer(await bookExplorer(f), side).moves, repMoves: k => rep.get(k),
      onProgress: pr => { A.BUILD.msg = 'Looked at ' + pr.requests + ' positions, ' + pr.added + ' replies to add\u2026'; renderBuild(); },
      stopped: () => A.BUILD.stop,
    });
    if (r.add.length) { addPaths(L, at, r.add); rebuildAt(posKeys(L)[at]); addedNote(side, r.add.length + (r.add.length === 1 ? ' reply' : ' replies')); }
    A.BUILD = { running: false, todo: r.todo, num: L.num, black: L.black,
      msg: (r.add.length ? 'Added ' + r.add.length + (r.add.length === 1 ? ' reply' : ' replies') + '. ' : 'Nothing to add. ')
        + (r.todo.length ? r.todo.length + (r.todo.length === 1 ? ' position needs' : ' positions need') + ' your move.' : 'Everything that comes up this often is covered.')
        + (r.truncated ? ' Stopped after ' + r.requests + ' positions: tap Build again to go on.' : '') };
  } catch (e) {
    A.BUILD = { running: false, todo: [], msg: e.login ? 'The Lichess opening explorer asks for a login: see above.' : 'Could not build: ' + esc(e.message) + '.' };
  }
  renderBuild();
}
$('#book').onclick = async e => {
  const b = e.target.closest('button');
  if (b && b.dataset.v) { BK.src = b.dataset.v; saveBK(); renderBook(); return; }
  if (b && b.id === 'bkme') {
    b.textContent = 'Looking up…';
    try {
      const r = await fetch('https://lichess.org/api/user/' + encodeURIComponent(RV.accs[0].u));
      const rating = r.ok ? ratingFromUser(await r.json()) : null;
      if (rating) { BK.rating = rating; saveBK(); }
    } catch (err) { /* offline: keep the current band */ }
    renderBook(); return;
  }
  if (b && b.id === 'bksave') { BK.token = $('#bktok').value.trim(); saveBK(); BOOKC.clear(); renderBook(); return; }
  if (b && b.id === 'bkrun') { if (!practicing()) runBuild(); return; }
  if (b && b.id === 'bkstop') { if (A.BUILD) A.BUILD.stop = true; return; }
  if (b && b.dataset.go !== undefined) {
    const t = A.BUILD && A.BUILD.shown && A.BUILD.shown[+b.dataset.go]; if (!t) return;
    const k = posKey(t.fen), l = lineThrough(A.lines, k, A.cur.side);
    if (l) jumpTo(l, posKeys(l).indexOf(k));
    return;
  }
  if (!A.BOOK || A.BOOK.L !== A.cur || A.BOOK.at !== A.mi) return;
  if (b && b.id === 'bkcommon') { addToRepertoire(A.cur, A.mi, A.BOOK.common.map(m => m.san), false); return; }
  const row = e.target.closest('.bkr'); if (!row) return;
  const m = A.BOOK.p.moves[+row.dataset.i]; if (!m) return;
  // in the repertoire already: go there; otherwise add it and go there
  const K = posKeys(A.cur)[A.mi];
  const l = A.lines.find(x => x.side === A.cur.side && (j => j >= 0 && j < x.n && stripCheck(x.mv[j + 1].san) === stripCheck(m.san))(posKeys(x).indexOf(K)));
  if (l) jumpTo(l, posKeys(l).indexOf(K) + 1); else addToRepertoire(A.cur, A.mi, [m.san], true);
};
$('#book').onchange = e => {
  if (e.target.id === 'bkrating') { BK.rating = +e.target.value; saveBK(); renderBook(); }
  if (e.target.id === 'bkcover') { BK.cover = +e.target.value; saveBK(); }
};
