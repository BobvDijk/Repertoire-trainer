// State shared between the app's modules (it changes as you use the app).
export const A = {
  pw: null,
  lines: [],
  chapters: [],
  pool: [],
  order: [],
  oi: 0,
  mi: 0,
  cur: null,
  playing: false,
  timer: null,
  flip: false,
  lastG: -1,
  wake: null,
  syncDirty: () => {}, // tells the sync engine (when signed in) that a synced document changed on this device
  peek: null, // practice paused to look around: {L, mi} to go back to
  cards: undefined, // everything you train and when it's due (see ../cards.js); stored as rp-edges, synced as progress.edges
  resetAt: undefined,
  PE: null,
  anchor: null,
  baseCi: -1,
  exKids: [],
  sel: null,
  et: null,
  EV: undefined,
  NOTES: undefined, // your notes and plans per position (see ../notes.js); stored as rp-notes, synced as notes
  REPC: {},
  delArm: null, // side whose "Remove repertoire" button waits for the confirming tap
  atT: null,
  touched: false, // you've tapped or typed since the app opened (or came back to the front)
  rmArm: null, // Remove move / Remove line button waiting for the confirming tap: {b, k, what, t}
  LASTRM: null, // the last removal, for Undo
  PEND: null,
  LASTADD: null,
  drag: null,
  rt: undefined,
  accArm: null, // account whose × waits for the confirming tap
  addOpen: false, // "+ Add account" opened
  QZ: null,
  TSIG: '',
  TT: false,
  TAB: 'moves',
  BOOK: null,
  bookT: null,
  BUILD: null, // {running, stop, msg, todo: [{path, fen, p}], num, black}
  WEAK: [],
  rebuildDue: false,
  atDue: false,
  puzzle: null, // a puzzle from your games is on the board (Train): {p: {id, g, m}, ...}
  planCard: null, // a plan to recall is on the board (Train)
  play: null, // playing the position out against Stockfish (Middlegames tab)
  drill: null, // an endgame drill on the board (Train)
  rec: null, // recording a line to add (✚ Add line): {side, L, base, start, g, moves}
  preview: false, // the board shows something else than the line (a mistake from a game); a tap goes back
};
