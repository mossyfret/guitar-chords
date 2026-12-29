import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { label, toSvguitar } from '../js/chords.js';
import { inOrder, isEarly, openedBy, taughtBy, isOpen, isReady, newChords, nextSong, songCleared, songComplete } from '../js/songs.js';
import { parseProgress } from '../js/store.js';
import { addScore, bestOf, isComplete, ratingFromCount, removeLastScore, scoresFor, streakOf, weakestPair } from '../js/scores.js';
import { clickTimes, position } from '../js/sound.js';
import { buildSw } from '../scripts/build-sw.js';
import { localDate, nextStep, planFor, steps } from '../js/today.js';
import { beatsPerBar, lengthText, timeline, whereAt } from '../js/together.js';
import { unsaved } from '../js/store.js';
import { noteValue, strumWords, timeSignature } from '../js/strum.js';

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
  const TONES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11],
    m7: [0, 3, 7, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], add9: [0, 2, 4, 7] };
  const note = (n) => (NOTE[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? 11 : 0)) % 12;
  const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);
  for (const [key, c] of Object.entries(chords)) {
    const name = label(key);
    const [, root, quality, bass] = name.match(/^([A-G][#b]?)([^/]*)(?:\/(.+))?$/);
    const want = [...TONES[quality].map((t) => (note(root) + t) % 12), ...(bass ? [note(bass)] : [])];
    // The usual open C7 has no fifth, as many guitar sevenths don't.
    const fifthless = { C7: 7 };
    const got = uniq(pitches(c).map((p) => p % 12));
    assert.deepEqual(got, uniq(want).filter((n) => n !== fifthless[key]), key);
    if (!bass) assert.equal(pitches(c)[0] % 12, key === 'B7' ? note('B') : note(root), `${key} root`);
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

test('58 songs in order, and every ready song has drawable chords, sources and real changes', () => {
  assert.deepEqual(songs.map((s) => s.number), Array.from({ length: 58 }, (_, i) => i + 1));
  for (const s of songs) {
    assert.ok(['yes', 'simplified', 'no'].includes(s.verified), s.title);
    if (!isReady(s)) continue;
    assert.ok(s.source.length, s.title);
    assert.ok(s.bpm >= 40 && s.bpm <= 160, `${s.title}: bpm`);
    assert.match(s.strum, /^(([D-][DU-]){4}|D{6})$/, `${s.title}: strum`);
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
    [['A', 'E', 'D'],
      ['G', 'Em'],
      ['C'],
      [],
      [],
      [],
      ['Am'],
      ['F'],
      [],
      ['Cadd9'],
      [],
      ['Dm'],
      [],
      ['B7', 'A7'],
      ['Asus4'],
      ['Em7 (planted)', 'G (planted)', 'Dsus4 (planted)', 'A7sus4 (planted)', 'Cadd9 (planted)'],
      ['Dmaj7', 'Em7'],
      ['Bm'],
      ['D7', 'G7', 'C7'],
      ['F#'],
      ['Cmaj7'],
      [],
      ['F#m'],
      ['Am7'],
      ['E7'],
      [],
      [],
      ['G/B', 'D/F#'],
      ['D7/F#'],
      ['Asus2', 'Dm7'],
      ['B', 'C (barre)', 'Cm'],
      ['Bb'],
      ['Gm', 'Eb', 'Dm (barre)'],
      ['Bm7', 'Dsus2'],
      ...songs.slice(34).map(() => [])]);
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

test('a later song opens early once its chords are known, and the path does not move', () => {
  const p = { songs: {} };
  const titles = (list) => list.map((s) => s.title);
  const opened = {};
  for (const s of songs) {
    const before = songs.filter((x) => isEarly(p, songs, x));
    rate(p, s.changes, 4);
    opened[s.number] = titles(openedBy(p, songs, s));
    const now = songs.filter((x) => isEarly(p, songs, x));
    assert.deepEqual(titles(now.filter((x) => !before.includes(x))).sort(), opened[s.number].toSorted(), s.title);
    const next = songs.find((x) => !songCleared(p, x));
    if (next) assert.equal(nextSong(p, songs), next, 'the path carries on in order');
    now.forEach((x) => assert.ok(isOpen(p, songs, x) && !newChords(songs, x.number).length, x.title));
  }
  assert.deepEqual([opened[1], opened[2]], [[], []]);
  assert.ok(opened[7].includes('Anaheim'));
  assert.ok(opened[8].includes('Actors'));
  assert.deepEqual(opened[12], ['Superlove', 'What You Do to Me', 'Back to Black', 'Pink Pony Club', 'Further']);
  assert.deepEqual(songs.filter((s) => s.bonus).map((s) => s.number), songs.slice(34).map((s) => s.number));
  // Each bonus sits after the song that opens it, and every song appears once.
  const order = inOrder(songs);
  assert.deepEqual([order.length, new Set(order).size], [songs.length, songs.length]);
  assert.deepEqual(order.filter((s) => !s.bonus), songs.slice(0, 34));
  for (const b of songs.slice(34)) {
    assert.ok(opened[taughtBy(songs, b).number].includes(b.title), b.title);
    assert.equal(order.slice(0, order.indexOf(b)).findLast((s) => !s.bonus), taughtBy(songs, b), b.title);
  }
  // Rating a bonus song can't open anything by itself.
  const q = { songs: {} };
  rate(q, songs[41].changes, 5, 5, 5);
  assert.equal(nextSong(q, songs), songs[0]);
  assert.equal(songs.some((s) => isEarly(q, songs, s)), false);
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
  for (let bpm = 40; bpm <= 160; bpm += 5) {
    clickTimes(bpm, 60).forEach((t, i) => assert.equal(position(t, bpm, 4).slot, (i * 2) % 8, `${bpm} bpm, click ${i}`));
  }
});

test('6/8 songs count six strums in two beats', () => {
  const at = (t) => { const p = position(t, 60, 2, 3, 6); return [p.chord, p.slot]; };
  assert.deepEqual([0, 0.34, 1, 1.7, 2, 3].map(at), [[0, 0], [0, 1], [0, 3], [0, 5], [1, 0], [1, 3]]);
  assert.match(timeSignature('DDDDDD'), /^6\/8/);
  assert.match(timeSignature('D-D-D-D-'), /^4\/4/);
});

test('Wonderwall keeps two fingers planted', () => {
  for (const c of songs[15].chords) {
    assert.deepEqual([chords[c].frets.slice(4), chords[c].fingers.slice(4)], [[3, 3], [3, 4]], c);
  }
});

test('today: a fixed plan of eight drills and a song', () => {
  const now = new Date();
  const p = { songs: {} };
  const first = planFor(p, songs, now);
  assert.deepEqual([first.song, first.weak.length, first.fresh.length, first.hasNew], [1, 4, 4, true]);
  rate(p, songs[0].changes, 4);
  rate(p, songs[1].changes, 2);
  assert.equal(planFor(p, songs, now), first, 'rating must not reshuffle it');
  assert.equal(steps(p, first).filter((s) => s.done).length, 3);
  // Next day: song 2 is current, so its change is the new chord block and the rest are weakest first.
  addScore(p, 'E', 'D', 1);
  const next = planFor(p, songs, new Date(now.getTime() + 864e5));
  assert.notEqual(next.date, localDate(now));
  assert.deepEqual([next.song, next.fresh[0].pair], [2, ['G', 'Em']]);
  assert.deepEqual(new Set(next.weak.map((x) => x.pair.join())), new Set(['A,E', 'E,D', 'D,A']));
  next.at = '2026-01-01T00:00:00.000Z';
  next.weak.concat(next.fresh).forEach((x) => rate(p, [x.pair], 3));
  assert.equal(nextStep(p, next).href, '#/today/play');
  next.played = true;
  assert.equal(nextStep(p, next).href, '#/today');
});

test('today: works at every point on the path, and replaces a broken plan', () => {
  const p = { songs: {} };
  for (const s of songs) {
    p.today = { date: localDate(), at: 'x', weak: [null] };
    const plan = planFor(p, songs);
    // Songs that share every change with earlier ones are already complete.
    assert.equal(plan.song, songs.find((x) => !songComplete(p, x))?.number ?? 58);
    rate(p, s.changes, 5, 5, 5);
  }
  delete p.today;
  assert.equal(planFor(p, songs).song, 58);
});

test('backup reminder counts ratings since the last export', () => {
  const p = { songs: {} };
  addScore(p, 'A', 'E', 4, '2026-12-01T10:00:00.000Z');
  addScore(p, 'A', 'D', 4, '2026-12-03T10:00:00.000Z');
  assert.equal(unsaved(p), 2);
  p.exportedAt = '2026-12-02T10:00:00.000Z';
  assert.equal(unsaved(p), 1);
});

test('chord order: whole bars, and only changes the song drills', () => {
  const formed = songs.filter((s) => s.form);
  assert.deepEqual(formed.map((s) => s.number), [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const s of formed) {
    assert.ok(['chart', 'ear'].includes(s.form.basis), s.title);
    const drilled = new Set(s.changes.map((p) => [...p].sort().join()));
    for (const part of [...s.form.sections.map((x) => [x]), s.form.sections]) {
      const beats = part.flatMap((x) => x.play).reduce((n, [, b]) => n + b, 0);
      assert.equal(beats % beatsPerBar(s), 0, s.title);
      const order = timeline(part, 2).map((x) => x.chord);
      order.slice(1).forEach((c, i) => assert.ok(c === order[i] || drilled.has([c, order[i]].sort().join()), `${s.title}: ${order[i]} to ${c}`));
    }
    assert.deepEqual([...new Set(s.form.sections.flatMap((x) => x.play.map(([c]) => c)))].sort(), [...s.chords].sort(), s.title);
  }
});

test('play-along: where you are, what is next and how long until it', () => {
  const line = timeline(songs[0].form.sections, 2);
  const at = (beat) => { const w = whereAt(line, beat); return [w.step.chord, w.next, w.beatsLeft]; };
  assert.deepEqual([0, 7, 8, 23].map(at), [['A', 'E', 8], ['A', 'E', 1], ['E', 'D', 8], ['D', 'A', 1]]);
  // The last A runs into the first A of the next round.
  assert.deepEqual([24, 32, 39].map(at), [['A', 'E', 16], ['A', 'E', 8], ['A', 'E', 1]]);
  assert.deepEqual(at(63), ['A', null, null]);
  assert.deepEqual([8, 4, 2, 1].map((b) => lengthText(b, 4)), ['2 bars', '1 bar', '2 beats', '1 beat']);
});

test('sw.js is up to date (npm run build:sw)', () => {
  assert.equal(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), buildSw());
});

test('strum patterns read as words and note values', () => {
  assert.equal(strumWords('D-DU-UDU'), 'Down, down, up, up, down, up');
  assert.equal(strumWords('DDDDDDDD'), 'Down ×8');
  assert.match(noteValue('D---D-DU'), /^eighth/);
  assert.match(noteValue('D-D-D-D-'), /^quarter/);
});
