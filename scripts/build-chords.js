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
  Bb: ['Bb', 'major', 0],
  Dsus2: ['D', 'sus2', 0],
  Gm: ['G', 'minor', 1],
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
  Bm7: {
    frets: [-1, 2, 0, 2, 0, 2], fingers: [0, 1, 0, 2, 0, 3], barres: [], baseFret: 1,
    why: 'chords-db starts with a barre that has F# in the bass',
  },
  // Five-string barres: the A and Am shapes moved up. chords-db adds the low E string.
  ...Object.fromEntries(Object.entries({
    B: [[-1, 2, 4, 4, 4, 2], [0, 1, 2, 3, 4, 1], 2, 1],
    'C (barre)': [[-1, 1, 3, 3, 3, 1], [0, 1, 2, 3, 4, 1], 1, 3],
    Eb: [[-1, 1, 3, 3, 3, 1], [0, 1, 2, 3, 4, 1], 1, 6],
    Cm: [[-1, 1, 3, 3, 2, 1], [0, 1, 3, 4, 2, 1], 1, 3],
    'Dm (barre)': [[-1, 1, 3, 3, 2, 1], [0, 1, 3, 4, 2, 1], 1, 5],
  }).map(([name, [frets, fingers, barre, baseFret]]) => [name, {
    frets, fingers, barres: [barre], baseFret, why: 'five-string barre',
  }])),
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
