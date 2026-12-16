// Pawn structures: a name for the pawn skeleton of a position (IQP, Carlsbad, Maroczy, ...), so the
// middlegames your repertoire leads to can be grouped by the plans that go with them.

/** The pawns in a FEN: {w: Set of squares, b: Set of squares}. */
export function pawns(fen) {
  const out = { w: new Set(), b: new Set() }, rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      if (ch === 'P' || ch === 'p') out[ch === 'P' ? 'w' : 'b'].add('abcdefgh'[f] + (8 - r));
      f++;
    }
  });
  return out;
}

const fileOf = (set, f) => [...set].filter(s => s[0] === f).map(s => +s[1]);

/**
 * The structures, in the order they are tried. Each test gets {w, b, has(side, sq), on(side, file),
 * none(side, file)}. Names are from White's side unless they say whose.
 */
export const STRUCTURES = [
  ['Isolated queen’s pawn (White)', p => p.on('w', 'd') && p.none('w', 'c') && p.none('w', 'e') && p.none('b', 'd')],
  ['Isolated queen’s pawn (Black)', p => p.on('b', 'd') && p.none('b', 'c') && p.none('b', 'e') && p.none('w', 'd')],
  ['Hanging pawns (White)', p => (p.has('w', 'c4') && p.has('w', 'd4')) && p.none('w', 'b') && p.none('w', 'e') && p.none('b', 'c') && p.none('b', 'd')],
  ['Hanging pawns (Black)', p => (p.has('b', 'c5') && p.has('b', 'd5')) && p.none('b', 'b') && p.none('b', 'e') && p.none('w', 'c') && p.none('w', 'd')],
  ['Carlsbad', p => p.has('w', 'd4') && p.none('w', 'c') && p.on('w', 'e') && p.has('b', 'd5') && p.has('b', 'c6') && p.none('b', 'e')],
  ['Carlsbad (reversed)', p => p.has('b', 'd5') && p.none('b', 'c') && p.on('b', 'e') && p.has('w', 'd4') && p.has('w', 'c3') && p.none('w', 'e')],
  ['Hedgehog', p => p.has('w', 'c4') && p.has('w', 'e4') && p.none('w', 'd') && p.none('b', 'c') && p.has('b', 'd6') && p.has('b', 'e6') && p.has('b', 'b6')],
  ['Maroczy bind', p => p.has('w', 'c4') && p.has('w', 'e4') && p.none('w', 'd') && p.none('b', 'c') && p.on('b', 'd')],
  ['Sicilian with …e5 (Boleslavsky)', p => p.has('w', 'e4') && p.none('w', 'd') && p.none('b', 'c') && p.has('b', 'd6') && p.has('b', 'e5')],
  ['Open Sicilian (Scheveningen / Najdorf)', p => p.has('w', 'e4') && p.none('w', 'd') && p.none('b', 'c') && p.on('b', 'd') && p.on('b', 'e')],
  ['French chain', p => p.has('w', 'd4') && p.has('w', 'e5') && p.has('b', 'd5') && p.has('b', 'e6')],
  ['Advance Caro-Kann', p => p.has('w', 'd4') && p.has('w', 'e5') && p.has('b', 'd5') && p.on('b', 'c') && !p.has('b', 'e6')],
  ['King’s Indian (closed centre)', p => p.has('w', 'd5') && p.has('w', 'e4') && p.has('b', 'd6') && p.has('b', 'e5')],
  ['Benoni', p => p.has('w', 'd5') && p.has('b', 'c5') && p.has('b', 'd6') && p.none('b', 'e')],
  ['Stonewall (White)', p => p.has('w', 'd4') && p.has('w', 'e3') && p.has('w', 'f4')],
  ['Stonewall (Black)', p => p.has('b', 'd5') && p.has('b', 'e6') && p.has('b', 'f5')],
  ['Slav / Caro-Kann (open e-file)', p => p.has('w', 'd4') && p.none('w', 'e') && p.has('b', 'c6') && p.none('b', 'd') && p.on('b', 'e')],
  ['Open centre', p => p.none('w', 'd') && p.none('w', 'e') && p.none('b', 'd') && p.none('b', 'e')],
];

/** The pawn structure of a position: a name from STRUCTURES, or its centre pawns ("Centre: d4 e3 v d5 e6"). */
export function structureOf(fen) {
  const { w, b } = pawns(fen), S = { w, b };
  const p = { w, b, has: (s, sq) => S[s].has(sq), on: (s, f) => fileOf(S[s], f).length > 0, none: (s, f) => fileOf(S[s], f).length === 0 };
  for (const [name, test] of STRUCTURES) if (test(p)) return name;
  const centre = set => [...set].filter(s => 'cde'.includes(s[0])).sort().join(' ') || '–';
  return 'Centre: ' + centre(w) + ' v ' + centre(b);
}

/**
 * Where your lines end: the distinct final positions (by key), grouped by structure or by chapter.
 * lines: prepared lines with pos/n/g/side; keyOf(line, i) gives the position key at ply i.
 * Returns [{name, ends: [{l, key, fen, n (lines ending there)}]}], the biggest groups first.
 */
export function lineEnds(lines, keyOf, by = 'structure', chapterName = g => String(g)) {
  const seen = new Map();
  for (const l of lines) {
    if (!l.n) continue;
    const key = keyOf(l, l.n), e = seen.get(key);
    if (e) e.n++; else seen.set(key, { l, key, fen: l.pos[l.n], n: 1 });
  }
  const groups = new Map();
  for (const e of seen.values()) {
    const name = by === 'chapter' ? chapterName(e.l.g) : structureOf(e.fen);
    (groups.get(name) || groups.set(name, []).get(name)).push(e);
  }
  return [...groups.entries()].map(([name, ends]) => ({ name, ends })).sort((a, b) => b.ends.length - a.ends.length || a.name.localeCompare(b.name));
}
