// Page helpers, storage and settings shared by the other UI modules.
import { A } from './state.js';

export const $ = s => document.querySelector(s) || (A.pw && A.pw.document.querySelector(s));

/* ---------- storage ---------- */
export const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
export const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } };
// Settings
export const S = { spd: 0.8, pau: 1, shuf: false, loop: true, stay: false, skip: true, mode: 'full', snd: false, say: false, eng: false, ...load('rp-set', {}) };
export const save = () => { store('rp-set', S); A.syncDirty('state'); };
// Smart review and Practice both pick lines by what's due
export const spaced = () => S.mode === 'smart' || S.mode === 'practice';
export const seen = new Set(load('rp-seen', []));
export const saveSeen = () => { store('rp-seen', [...seen]); A.syncDirty('progress'); };
export const seenPos = new Set(load('rp-pos', []));
export const savePos = () => { store('rp-pos', [...seenPos]); A.syncDirty('progress'); };
A.cards = load('rp-edges', {}); // the name from before cards had kinds
A.resetAt = load('rp-reset-at', 0);
export const saveCards = () => { store('rp-edges', A.cards); A.syncDirty('progress'); };
addEventListener('pagehide', saveCards);

// A short note under the board controls (until the position changes).
export function note(html) {
  $('#note').innerHTML = html; $('#note').classList.remove('hide');
  $('#note').style.setProperty('--ctlh', $('.ctl').offsetHeight + 'px'); // pinned just below the controls on phones
}
export const hideNote = () => $('#note').classList.add('hide');

export const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
