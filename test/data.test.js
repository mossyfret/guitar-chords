import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toSvguitar } from '../js/chords.js';
import { isOpen, isReady, newChords, nextSong, songCleared, songComplete } from '../js/songs.js';
import { parseProgress } from '../js/store.js';
import { addScore, bestOf, isComplete, ratingFromCount, removeLastScore, scoresFor, streakOf, weakestPair } from '../js/scores.js';
import { clickTimes, position } from '../js/sound.js';
import { noteValue, strumWords } from '../js/strum.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const songs = read('../data/songs.json');
const chords = read('../data/chords.json');
const db = read('../vendor/chords-db.guitar.json');

const OPEN = [40, 45, 50, 55, 59, 64]; // E A D G B e, as MIDI notes
const pitch = (string, fret, baseFret) => OPEN[string] + (fret ? fret + baseFret - 1 : 0);
const pitches = ({ frets, baseFret }) =>
  frets.flatMap((f, i) => (f < 0 ? [] : [pitch(i, f, baseFret)]));

// Rebuild the sounding notes from svguitar's input alone.
function soundOf({ fingers, barres, position }) {
  const at = new Map();
  for (const b of barres) for (let s = b.toString; s <= b.fromString; s++) at.set(s, b.fret);
  for (const [s, f] of fingers) at.set(s, f);
  return [...at].filter(([, f]) => f !== 'x').sort((a, b) => b[0] - a[0])
    .map(([s, f]) => pitch(6 - s, f, position));
}

test('conversion keeps the notes chords-db publishes, for every shape we take from it', () => {
  for (const [name, c] of Object.entries(chords)) {
    assert.deepEqual(soundOf(toSvguitar(c)), pitches(c), name);
    const m = c.source.match(/^chords-db: (\S+) (\S+) #(\d+)$/);
    if (!m) continue;
    const p = db.chords[m[1]].find((x) => x.suffix === m[2]).positions[m[3]];
    assert.deepEqual([c.frets, c.fingers, c.baseFret, c.barres], [p.frets, p.fingers, p.baseFret, p.barres], name);
    assert.deepEqual(soundOf(toSvguitar(c)), p.midi, name);
  }
});

test('baseFret above 1 converts correctly (chords-db shapes up the neck)', () => {
  let checked = 0;
  for (const key of ['G', 'C', 'D', 'F', 'B']) {
    for (const suffix of ['major', 'minor']) {
      for (const p of db.chords[key].find((c) => c.suffix === suffix).positions) {
        if (p.baseFret === 1) continue;
        assert.deepEqual(soundOf(toSvguitar(p)), p.midi, `${key} ${suffix} at ${p.baseFret}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 20, `only ${checked} checked`);
});

test('every chord contains exactly the notes its name says, with the right bass', () => {
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const TONES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11] };
  const note = (n) => (NOTE[n[0]] + (n[1] === '#' ? 1 : 0)) % 12;
  const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);
  for (const [name, c] of Object.entries(chords)) {
    const [, root, quality, bass] = name.match(/^([A-G]#?)([^/]*)(?:\/(.+))?$/);
    const want = [...TONES[quality].map((t) => (note(root) + t) % 12), ...(bass ? [note(bass)] : [])];
    assert.deepEqual(uniq(pitches(c).map((p) => p % 12)), uniq(want), name);
    if (bass) assert.equal(pitches(c)[0] % 12, note(bass), `${name} bass`);
  }
});

test('known shapes are the common beginner ones', () => {
  const f = (n) => chords[n].frets.map((x) => (x < 0 ? 'x' : x)).join('');
  assert.deepEqual(['G', 'C', 'D', 'F', 'Bm', 'D7/F#', 'Fmaj7'].map(f),
    ['320003', 'x32010', 'xx0232', 'xx3211', 'x24432', '200212', 'xx3210']);
});

test('fingerings are playable data: fretted strings have a finger, others do not', () => {
  for (const [name, c] of Object.entries(chords)) {
    assert.equal(c.frets.length, 6, name);
    c.frets.forEach((f, i) => assert.equal(c.fingers[i] > 0, f > 0, `${name} string ${i}`));
  }
});

test('30 songs in order, and every ready song has drawable chords, sources and real changes', () => {
  assert.deepEqual(songs.map((s) => s.number), Array.from({ length: 30 }, (_, i) => i + 1));
  for (const s of songs) {
    assert.ok(['yes', 'simplified', 'no'].includes(s.verified), s.title);
    if (!isReady(s)) continue;
    assert.ok(s.source.length, s.title);
    assert.ok(s.bpm >= 40 && s.bpm <= 140, `${s.title}: bpm`);
    assert.match(s.strum, /^([D-][DU-]){4}$/, `${s.title}: strum`);
    assert.ok(['chart', 'order', 'starter'].includes(s.strumBasis), s.title);
    if (s.verified === 'simplified') assert.ok(s.note, s.title);
    s.chords.forEach((c) => assert.ok(chords[c], `${s.title}: ${c}`));
    assert.deepEqual([...new Set(s.changes.flat())].sort(), [...s.chords].sort(), s.title);
    const keys = s.changes.map((p) => [...p].sort().join());
    assert.equal(new Set(keys).size, keys.length, `${s.title}: duplicate change`);
  }
  assert.ok(chords.Fmaj7);
  assert.deepEqual(songs.filter((s) => s.style === 'fingerpicking').map((s) => s.number), [23, 25, 26, 29, 30]);
});

test('new chords come from song order', () => {
  assert.deepEqual(songs.filter(isReady).map((s) => newChords(songs, s.number)),
    [['A', 'E', 'D'], ['G', 'Em'], ['C'], [], [], [], ['Am'], ['F'], []]);
});

const rate = (progress, pairs, ...ratings) => pairs.forEach((p) => ratings.forEach((r) => addScore(progress, ...p, r)));

test('sunglasses on every change unlock the next song', () => {
  const p = { songs: {} };
  const [one, two, three] = songs;
  assert.deepEqual([one, two].map((s) => isOpen(p, songs, s)), [true, false]);
  rate(p, one.changes.slice(1), 4);
  rate(p, one.changes.slice(0, 1), 3);
  assert.equal(isOpen(p, songs, two), false);
  rate(p, one.changes.slice(0, 1), 4, 1); // a later bad go doesn't lock it again
  assert.deepEqual([two, three].map((s) => isOpen(p, songs, s)), [true, false]);
  assert.equal(nextSong(p, songs), two);
  assert.equal(songComplete(p, one), false);
});

test('three star-eyes in a row complete a change, and all changes complete the song', () => {
  const p = { songs: {} };
  const [one] = songs;
  rate(p, one.changes, 5, 5, 4, 5, 5);
  assert.deepEqual([streakOf(scoresFor(p, 'A', 'E')), songComplete(p, one)], [2, false]);
  rate(p, one.changes, 5);
  assert.equal(songComplete(p, one), true);
  rate(p, one.changes, 1);
  assert.deepEqual([streakOf(scoresFor(p, 'A', 'E')), songComplete(p, one)], [0, true]);
});

test('Fmaj7 unlocks but does not complete', () => {
  const p = { songs: {} };
  const eight = songs[7];
  rate(p, eight.changes.map((c) => c.map((x) => (x === 'F' ? 'Fmaj7' : x))), 5, 5, 5);
  assert.deepEqual([songCleared(p, eight), songComplete(p, eight)], [true, false]);
});

test('with every ready song cleared, next is the first unfinished one', () => {
  const p = { songs: {} };
  const ready = songs.filter(isReady);
  ready.forEach((s) => rate(p, s.changes, 4));
  assert.equal(nextSong(p, songs).number, 1);
  ready.forEach((s) => rate(p, s.changes, 5, 5, 5));
  assert.equal(nextSong(p, songs), undefined);
});

test('import rejects anything that is not a progress file', () => {
  const good = { app: 'guitar-practice', version: 1, songs: { 1: 'done' } };
  assert.deepEqual(parseProgress(JSON.stringify(good)), { ...good, scores: {} }, 'stage 1 backups still load');
  const scored = { ...good, scores: { 'D|G': [{ at: '2026-12-28T10:00:00.000Z', rating: 3 }] }, metronome: { on: true, bpm: 60 } };
  assert.deepEqual(parseProgress(JSON.stringify(scored)), scored);
  for (const bad of [{ scores: { 'D|G': [] } }, { scores: { 'D|G': [{ at: 'x', rating: 4 }] } },
    { scores: { 'D|G': [{ at: '2026-12-28', rating: 6 }] } }, { metronome: { on: true, bpm: 500 } }, { drillMode: 'x' }]) {
    assert.throws(() => parseProgress(JSON.stringify({ ...good, ...bad })), JSON.stringify(bad));
  }
  for (const bad of ['', '[]', 'null', '{"app":"guitar-practice","version":1,"songs":{"1":"nope"}}',
    '{"app":"guitar-practice","version":1,"songs":null}', '{"app":"other","version":1,"songs":{}}']) {
    assert.throws(() => parseProgress(bad), bad);
  }
});

test('ratings: shared by pair, best, undo', () => {
  const p = { songs: {} };
  assert.equal(bestOf(scoresFor(p, 'G', 'D')), null);
  addScore(p, 'G', 'D', 4);
  addScore(p, 'D', 'G', 5);
  addScore(p, 'G', 'D', 2);
  assert.deepEqual([bestOf(scoresFor(p, 'D', 'G')), isComplete(scoresFor(p, 'G', 'D'))], [5, false]);
  removeLastScore(p, 'G', 'D');
  assert.deepEqual(scoresFor(p, 'G', 'D').map((s) => s.rating), [4, 5]);
});

test('weakest change: untested first, then lowest best', () => {
  const p = { songs: {} };
  const pairs = [['A', 'E'], ['E', 'D'], ['D', 'A']];
  assert.deepEqual(weakestPair(p, pairs), ['A', 'E']);
  addScore(p, 'A', 'E', 2);
  assert.deepEqual(weakestPair(p, pairs), ['E', 'D']);
  addScore(p, 'E', 'D', 3);
  addScore(p, 'D', 'A', 1);
  assert.deepEqual(weakestPair(p, pairs), ['D', 'A']);
});

test('counts saved by the first version become faces', () => {
  assert.deepEqual([0, 14, 15, 30, 45, 59, 60, 200].map(ratingFromCount), [1, 1, 2, 3, 4, 4, 5, 5]);
  const old = { app: 'guitar-practice', version: 1, songs: {}, scores: { 'D|G': [{ at: '2026-12-28T10:00:00.000Z', count: 62 }] } };
  assert.deepEqual(parseProgress(JSON.stringify(old)).scores, { 'D|G': [{ at: '2026-12-28T10:00:00.000Z', rating: 5 }] });
});

test('metronome clicks land on the beat', () => {
  assert.equal(clickTimes(60, 60).length, 60);
  assert.deepEqual(clickTimes(120, 2), [0, 0.5, 1, 1.5]);
  assert.equal(clickTimes(40, 60).length, 40);
});

test('switch timing: one bar per chord when strumming, one beat in the speed test', () => {
  const at = (t, beats) => Object.values(position(t, 60, beats));
  assert.deepEqual(at(0, 4), [0, 0, 4]);
  assert.deepEqual(at(3.5, 4), [0, 7, 1]);
  assert.deepEqual(at(4, 4), [1, 0, 4]);
  assert.deepEqual(at(8, 4), [0, 0, 4]);
  assert.deepEqual([0, 1, 2, 3].map((t) => position(t, 60, 1).chord), [0, 1, 0, 1]);
  // Every click lands on its own beat, whatever the tempo.
  for (let bpm = 40; bpm <= 140; bpm += 5) {
    clickTimes(bpm, 60).forEach((t, i) => assert.equal(position(t, bpm, 4).slot, (i * 2) % 8, `${bpm} bpm, click ${i}`));
  }
});

test('strum patterns read as words and note values', () => {
  assert.equal(strumWords('D-DU-UDU'), 'Down, down, up, up, down, up');
  assert.equal(strumWords('DDDDDDDD'), 'Down ×8');
  assert.match(noteValue('D---D-DU'), /^Eighth/);
  assert.match(noteValue('D-D-D-D-'), /^Quarter/);
});
