// Sync between devices (Firebase; see ../sync.js).
import { $, S, load, seen, seenPos, store } from './dom.js';
import { A } from './state.js';
import { ADD, OPT, RM, TX, buildAll, impStatus, refreshPlayer, resumeAt, start } from './repertoire.js';
import { FED, REV, RV, rvRender, rvStore } from './games.js';
import { capReviewed } from '../review.js';
import { createSync, mergeEvals } from '../sync.js';
import { firebaseConfig } from '../firebase-config.js';
import { setPlay, updProg } from './player.js';
import { uiSync } from './board.js';
import { notesChanged } from './notes.js';

/* ---------- sync between devices (Firebase; see sync.js) ---------- */
// What each synced document holds on this device, and how to take one over from another device.
function syncRead(k) {
  if (k === 'pgn-w' || k === 'pgn-b') return TX[k[4]] || '';
  if (k === 'state') return { set: { ...S }, opt: { w: OPT.w, b: OPT.b }, rm: { w: RM.w, b: RM.b }, add: { w: ADD.w, b: ADD.b },
    lichess: { accs: RV.accs.map(x => x.u), af: RV.af, reviewed: capReviewed([...REV]), fed: capReviewed([...FED]) } };
  if (k === 'progress') {
    const at = load('rp-at', null), split = load('rp-evals-split', false); // evaluations in their own document yet?
    return { seen: [...seen], pos: [...seenPos], edges: A.cards, resetAt: A.resetAt, ...(split ? {} : { evals: A.EV }), ...(at ? { at } : {}) };
  }
  if (k === 'evals') return A.EV;
  if (k === 'notes') return A.NOTES;
}
function syncWrite(k, v) {
  if (k === 'pgn-w' || k === 'pgn-b') {
    const sd = k[4]; TX[sd] = v || '';
    try { if (v) localStorage.setItem('rp-pgn-' + sd, v); else localStorage.removeItem('rp-pgn-' + sd); } catch (e) { /* full */ }
    A.rebuildDue = true;
  } else if (k === 'state') {
    const before = JSON.stringify([OPT.w, OPT.b, RM.w, RM.b, ADD.w, ADD.b]);
    Object.assign(S, v.set || {}); store('rp-set', S); uiSync.forEach(f => f());
    OPT.w = (v.opt || {}).w || { mainOnly: false }; OPT.b = (v.opt || {}).b || { mainOnly: false }; store('rp-pgnopt', OPT);
    RM.w = (v.rm || {}).w || []; RM.b = (v.rm || {}).b || []; store('rp-removed', RM);
    if (v.add) { ADD.w = v.add.w || []; ADD.b = v.add.b || []; store('rp-added', ADD); }
    const L = v.lichess || {}, names = L.accs || [];
    const keep = names.map(u => RV.accs.find(x => x.u.toLowerCase() === u.toLowerCase()) || { u, last: 0 });
    const lc = new Set(names.map(u => u.toLowerCase()));
    RV.games = RV.games.filter(g => lc.has(g.a)); RV.accs = keep;
    Object.assign(RV, { af: L.af || '' });
    (L.reviewed || []).forEach(k => REV.add(k)); // reviewed on any device = reviewed everywhere
    (L.fed || []).forEach(k => FED.add(k));
    rvStore(); rvRender();
    if (JSON.stringify([OPT.w, OPT.b, RM.w, RM.b, ADD.w, ADD.b]) !== before) A.rebuildDue = true;
  } else if (k === 'progress') {
    seen.clear(); (v.seen || []).forEach(x => seen.add(x)); store('rp-seen', [...seen]);
    seenPos.clear(); (v.pos || []).forEach(x => seenPos.add(x)); store('rp-pos', [...seenPos]);
    A.cards = v.edges || {}; store('rp-edges', A.cards);
    A.resetAt = v.resetAt || 0; store('rp-reset-at', A.resetAt);
    if (v.evals) { A.EV = mergeEvals(A.EV, v.evals); store('rp-evals', A.EV); } // from devices on an older version
    const at = load('rp-at', null);
    if (v.at && (!at || v.at.t > at.t)) { store('rp-at', v.at); if (!A.touched) A.atDue = true; }
    A.PE = null; if (A.cur) updProg();
  } else if (k === 'evals') {
    A.EV = v || {}; store('rp-evals', A.EV); store('rp-evals-split', true);
  } else if (k === 'notes') {
    A.NOTES = v || {}; store('rp-notes', A.NOTES); notesChanged();
  }
  clearTimeout(syncWrite.t); syncWrite.t = setTimeout(applyRebuild, 0);
}
// After repertoires or removals arrived from another device: rebuild and show them.
function applyRebuild() {
  if (A.atDue && !A.rebuildDue) { // newer place from another device, and you haven't started here yet
    A.atDue = false;
    if (!A.touched && A.lines.length && !$('#player').classList.contains('hide') && !(A.QZ && A.QZ.on)) { setPlay(false); resumeAt(); }
    return;
  }
  A.atDue = false;
  if (!A.rebuildDue) return;
  A.rebuildDue = false;
  const onPlayer = !$('#player').classList.contains('hide'), had = !!A.cur;
  buildAll(); impStatus(); rvRender();
  if (!A.lines.length) { A.cur = null; if (onPlayer) $('#load2').click(); $('#back').classList.add('hide'); return; }
  if (onPlayer || !had) { if (onPlayer) refreshPlayer(true); else start(undefined, undefined, true); }
  else $('#back').classList.remove('hide');
}
const SY = { fb: null, user: null, sync: null, busy: false, oldRules: false };
const syMeta = { get: k => (load('rp-sync-meta', {}))[k] || 0, set: (k, t) => { const m = load('rp-sync-meta', {}); m[k] = t; store('rp-sync-meta', m); } };
const device = load('rp-device', '') || (() => { const d = Math.random().toString(36).slice(2, 10); store('rp-device', d); return d; })();
// local Firebase emulators for development: http://localhost:8000/?emulator
const emulator = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator');
const fbConfig = emulator ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-repertoire', appId: 'demo' } : firebaseConfig;
const syStatus = t => { $('#systat').textContent = t || ''; };
function syShow() {
  // until Firebase has loaded, trust the email remembered from the last sign-in
  const remembered = !SY.fb && fbConfig ? load('rp-sync-user', '') : '';
  const on = !!SY.user || !!remembered;
  $('#syform').classList.toggle('hide', on || !fbConfig); $('#syon').classList.toggle('hide', !on);
  $('#sywho').textContent = SY.user ? SY.user.email : remembered;
  $('#synote').textContent = !fbConfig ? 'Sync isn’t set up for this site yet (see README).'
    : on ? 'Your repertoires, settings, removed moves, Lichess accounts and progress are kept in step on every device you sign in on.'
    : 'Sign in on each device to keep repertoires, settings and progress in step. On a device that already has data, the account’s repertoires and settings replace it; progress is combined.';
}
async function syFirebase() {
  if (!SY.fb) {
    const { connectFirebase } = await import('../sync-firebase.js');
    SY.fb = await connectFirebase(fbConfig, { emulator });
    SY.fb.onUser(u => {
      SY.user = u; syShow();
      if (u) { store('rp-sync-user', u.email); syStart(); }
      else { if (SY.sync) SY.sync.stop(); SY.sync = null; A.syncDirty = () => {}; localStorage.removeItem('rp-sync-user'); }
    });
  }
  return SY.fb;
}
async function syStart() {
  if (SY.sync || !SY.user) return;
  SY.sync = createSync({ backend: SY.fb.backend(SY.user.uid), read: syncRead, write: syncWrite, meta: syMeta, device, status: syStatus,
    uploaded: k => { if (k === 'evals') { store('rp-evals-split', true); SY.oldRules = false; } },
    // Firestore rules from before the evals document: keep evaluations in progress (as before) and say so
    failed: (k, e) => (k === 'evals' || k === 'notes') && /permission/i.test(e && (e.code || e.message)) && (SY.oldRules = true) });
  A.syncDirty = k => SY.sync && SY.sync.dirty(k);
  await syNow();
}
async function syNow() {
  if (!SY.sync) return;
  try {
    await SY.sync.syncAll();
    syStatus('Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      + (SY.oldRules ? ' · update the Firestore rules to sync engine evaluations and notes (see README)' : ''));
  }
  catch (e) { syStatus(navigator.onLine === false ? 'Offline — will sync when you’re back online' : 'Sync failed: ' + (e.message || e)); }
}
async function syAuth(kind) {
  if (SY.busy) return;
  const email = $('#syemail').value.trim(), pw = $('#sypw').value;
  if (!email) { syStatus('Enter your email'); return; }
  SY.busy = true; syStatus(kind === 'forgot' ? 'Sending…' : 'Signing in…');
  try {
    const fb = await syFirebase();
    if (kind === 'up') await fb.signUp(email, pw);
    else if (kind === 'in') await fb.signIn(email, pw);
    else { await fb.resetPassword(email); syStatus('Password reset email sent to ' + email); return; }
    $('#sypw').value = '';
  } catch (e) { const { authMessage } = await import('../sync-firebase.js'); syStatus(authMessage(e)); }
  finally { SY.busy = false; }
}
$('#syin').onclick = () => syAuth('in'); $('#syup').onclick = () => syAuth('up'); $('#syforgot').onclick = () => syAuth('forgot');
$('#sypw').addEventListener('keydown', e => { if (e.key === 'Enter') syAuth('in'); });
$('#synow').onclick = syNow;
$('#syoff').onclick = async () => {
  if (SY.sync) { await SY.sync.flush(); SY.sync.stop(); SY.sync = null; }
  A.syncDirty = () => {}; store('rp-sync-meta', {}); localStorage.removeItem('rp-sync-user'); localStorage.removeItem('rp-evals-split');
  if (SY.fb) await SY.fb.signOut();
  syStatus('Signed out. This device keeps its data.');
};
document.addEventListener('visibilitychange', () => {
  if (!SY.sync) return;
  if (document.visibilityState === 'hidden') SY.sync.flush(); else syNow();
});
addEventListener('online', () => { if (SY.sync) syNow(); });
syShow();
// Signed in before on this device: reconnect in the background (the app works without it).
if (fbConfig && load('rp-sync-user', '')) { syStatus('Connecting…'); syFirebase().catch(() => syStatus('Offline — will sync when you’re back online')); }
