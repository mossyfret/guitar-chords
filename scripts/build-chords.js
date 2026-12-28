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
