// Cards: everything you train, in one store with one spaced-repetition schedule.
//
// A card is [timesRight, lastMs, timesWrong] under an id: cards[id]. The id says what kind of card it
// is: "kind:rest". Ids without a known prefix are repertoire moves (a position + move, see
// position.js edgeKeys), the first kind and the one stored before cards had kinds, so existing
// progress needs no conversion and syncs with older versions of the app.
//
// A card is due when the time since its last review is longer than the interval for the number of
// times you got it right. Getting it wrong starts its schedule over.

/** Review intervals by times right: 0h, 4h, 1d, 3d, 7d, 16d, 35d (capped at the last). */
export const INTERVALS = [0, 4, 24, 72, 168, 384, 840].map(h => h * 36e5);
export const MAX_DUE = 10;

/** The kinds of cards. More come with game analysis (puzzles), middlegames (plans) and endgames. */
export const KINDS = {
  move: { name: 'Repertoire moves', intervals: INTERVALS },
  puzzle: { name: 'Puzzles from your games', intervals: INTERVALS },
  plan: { name: 'Middlegame plans', intervals: INTERVALS },
  endgame: { name: 'Endgame drills', intervals: INTERVALS },
};

/** The kind of card an id is. */
export function kindOf(id) {
  const m = /^([a-z]+):/.exec(id);
  return m && m[1] !== 'move' && KINDS[m[1]] ? m[1] : 'move';
}
/** The id of a card of a kind (repertoire moves keep their plain position + move key). */
export const cardId = (kind, key) => kind === 'move' ? key : kind + ':' + key;

/** How overdue a card is: >= 1 means due. Cards you never did score the maximum (10). */
export function dueness(cards, id, now = Date.now()) {
  const c = cards[id];
  if (!c) return MAX_DUE;
  const ivs = KINDS[kindOf(id)].intervals, iv = ivs[Math.min(c[0], ivs.length - 1)];
  return iv ? Math.min(MAX_DUE, (now - c[1]) / iv) : MAX_DUE; // never right yet: due right away
}
export const isDue = (cards, id, now = Date.now()) => dueness(cards, id, now) >= 1;

/**
 * Where a card stands: "new" (never done), "due" (to do now), "learning" (done, but not yet right
 * twice in a row) or "known" (right at least twice).
 */
export function status(cards, id, now = Date.now()) {
  const c = cards[id];
  if (!c) return 'new';
  if (isDue(cards, id, now)) return 'due';
  return c[0] >= 2 ? 'known' : 'learning';
}

/** Counts per status for a set of card ids. */
export function summary(cards, ids, now = Date.now()) {
  const s = { known: 0, learning: 0, due: 0, new: 0, all: 0 };
  for (const id of ids) { s[status(cards, id, now)]++; s.all++; }
  return s;
}

/** The due cards among ids, most overdue first. */
export function dueList(cards, ids, now = Date.now()) {
  return [...ids].map(id => [id, dueness(cards, id, now)]).filter(([, d]) => d >= 1).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** Right: the next review is one interval further away. */
export function recordRight(cards, id, now = Date.now()) {
  const c = cards[id] || (cards[id] = [0, 0]);
  c[0]++; c[1] = now;
  return c;
}

/** Wrong while training: start the schedule over (due again after the first interval, 4 hours). */
export function recordWrong(cards, id, now = Date.now()) {
  const c = cards[id];
  return (cards[id] = [1, now, ((c && c[2]) || 0) + 1]);
}

/** Wrong in a real game: due right away, and counted as a mistake. */
export function recordLapse(cards, id, now = Date.now()) {
  const c = cards[id];
  return (cards[id] = [0, now, ((c && c[2]) || 0) + 1]);
}

/** Add a card to do (e.g. a puzzle from a game): due right away. Keeps a card that's already there. */
export function addCard(cards, id, now = Date.now()) {
  return cards[id] || (cards[id] = [0, now, 0]);
}

/** How many cards of each kind there are, and how many are due: {kind: {all, due}}. */
export function kindCounts(cards, now = Date.now()) {
  const out = {};
  for (const id of Object.keys(cards)) {
    const k = out[kindOf(id)] || (out[kindOf(id)] = { all: 0, due: 0 });
    k.all++; if (isDue(cards, id, now)) k.due++;
  }
  return out;
}
