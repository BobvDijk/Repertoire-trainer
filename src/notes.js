// Your notes and plans per position: {posKey: {x: text, f: FEN, s: 'w'|'b' (your side), n: line name, t: changed-at ms}}.
// Synced as the "notes" document, merged per position (the newest change wins; a cleared note keeps
// its time so the clearing wins too). Each note with text is a "what's the plan?" card.
import { cardId } from './cards.js';

export function mergeNotes(a, b) {
  const out = { ...(a || {}) };
  for (const [k, n] of Object.entries(b || {})) if (!out[k] || (n.t || 0) > (out[k].t || 0)) out[k] = n;
  return out;
}
const canon = o => JSON.stringify(Object.keys(o || {}).sort().map(k => [k, o[k]]));
export const sameNotes = (a, b) => canon(a) === canon(b);

/** Set (or clear, with empty text) the note on a position. */
export function setNote(notes, key, { x, f, s, n }, now = Date.now()) {
  notes[key] = { x: (x || '').trim(), f, s, n, t: now };
  return notes[key];
}
/** The notes with text: [{key, id (its plan card), ...note}]. */
export const planNotes = notes => Object.entries(notes || {}).filter(([, n]) => n && n.x).map(([key, n]) => ({ key, id: cardId('plan', key), ...n }));
