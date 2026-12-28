// Builds data/chords.json from vendor/chords-db.guitar.json plus hand-written shapes.
// Frets and fingers run low E to high e. -1 = don't play, 0 = open.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const db = read('../vendor/chords-db.guitar.json');

// name: [chords-db key, chords-db suffix, position index]
const FROM_DB = {
  A: ['A', 'major', 0],
  Am: ['A', 'minor', 0],
  C: ['C', 'major', 0],
  D: ['D', 'major', 0],
  E: ['E', 'major', 0],
  Em: ['E', 'minor', 0],
  Fmaj7: ['F', 'maj7', 0],
  G: ['G', 'major', 0],
  A7: ['A', '7', 0],
  Am7: ['A', 'm7', 0],
  Asus2: ['A', 'sus2', 0],
  Asus4: ['A', 'sus4', 0],
  B7: ['B', '7', 0],
  C7: ['C', '7', 0],
  Cadd9: ['C', 'add9', 0],
  'D/F#': ['D', '/F#', 0],
  D7: ['D', '7', 0],
  Dm: ['D', 'minor', 0],
  Dm7: ['D', 'm7', 0],
  Dmaj7: ['D', 'maj7', 0],
  E7: ['E', '7', 0],
  Em7: ['E', 'm7', 1],
  'F#': ['Fsharp', 'major', 0],
  'F#m': ['Fsharp', 'minor', 0],
  'G/B': ['G', '/B', 1],
  G7: ['G', '7', 0],
};

const BY_HAND = {
  F: {
    frets: [-1, -1, 3, 2, 1, 1], fingers: [0, 0, 3, 2, 1, 1], barres: [1], baseFret: 1,
    why: 'chords-db only has full barre versions',
  },
  Bm: {
    frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], barres: [2], baseFret: 1,
    why: 'chords-db only has a six-string barre at this fret',
  },
  'D7/F#': {
    frets: [2, 0, 0, 2, 1, 2], fingers: [2, 0, 0, 3, 1, 4], barres: [], baseFret: 1,
    why: 'missing from chords-db',
  },
  Cmaj7: {
    frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], barres: [], baseFret: 1,
    why: 'chords-db adds a low G that beginners skip',
  },
  // "(planted)" shapes keep the ring and little fingers on the top two strings.
  ...Object.fromEntries(Object.entries({
    Em7: [[0, 2, 2, 0, 3, 3], [0, 1, 2, 0, 3, 4]],
    G: [[3, 2, 0, 0, 3, 3], [2, 1, 0, 0, 3, 4]],
    Dsus4: [[-1, -1, 0, 2, 3, 3], [0, 0, 0, 1, 3, 4]],
    A7sus4: [[-1, 0, 2, 0, 3, 3], [0, 0, 1, 0, 3, 4]],
    Cadd9: [[-1, 3, 2, 0, 3, 3], [0, 2, 1, 0, 3, 4]],
  }).map(([name, [frets, fingers]]) => [`${name} (planted)`, {
    frets, fingers, barres: [], baseFret: 1, why: 'ring and little fingers stay put',
  }])),
  // "(drop D)" shapes need the low E string tuned down to D.
  ...Object.fromEntries(Object.entries({
    Dmaj7: [[0, 1, 3, 3, -1, -1], [0, 1, 3, 4, 0, 0], [], 9],
    Bsus2: [[1, 1, 3, 3, -1, -1], [1, 1, 3, 4, 0, 0], [1], 9],
    Gsus2: [[1, 1, 3, 3, -1, -1], [1, 1, 3, 4, 0, 0], [1], 5],
    B5: [[1, 1, 1, -1, -1, -1], [1, 1, 1, 0, 0, 0], [1], 9],
    A5: [[1, 1, 1, -1, -1, -1], [1, 1, 1, 0, 0, 0], [1], 7],
    G5: [[1, 1, 1, -1, -1, -1], [1, 1, 1, 0, 0, 0], [1], 5],
    D5: [[0, 0, 0, -1, -1, -1], [0, 0, 0, 0, 0, 0], [], 1],
  }).map(([name, [frets, fingers, barres, baseFret]]) => [`${name} (drop D)`, {
    frets, fingers, barres, baseFret, tuning: ['D', 'A', 'D', 'G', 'B', 'E'], why: 'drop D tuning',
  }])),
};

const out = {};
for (const [name, [key, suffix, index]] of Object.entries(FROM_DB)) {
  const entry = db.chords[key].find((c) => c.suffix === suffix);
  const { frets, fingers, barres, baseFret } = entry.positions[index];
  out[name] = { frets, fingers, barres, baseFret, source: `chords-db: ${key} ${suffix} #${index}` };
}
for (const [name, { why, ...shape }] of Object.entries(BY_HAND)) {
  out[name] = { ...shape, source: `by hand: ${why}` };
}
const lines = Object.keys(out).sort().map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(out[n])}`);
writeFileSync(new URL('../data/chords.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
console.log(`Wrote ${lines.length} chords`);
