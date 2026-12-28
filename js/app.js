import { drawChord } from './chords.js';
import { h } from './dom.js';
import { drillLink, drillPairs, drillScreen, stopDrill } from './drill.js';
import { bestOf, isPassed, scoresFor, slowestPair } from './scores.js';
import { STATUSES, isReady, newChords, nextSong } from './songs.js';
import { keepAwake } from './wake.js';
import { load, parseProgress, save } from './store.js';

const app = document.querySelector('#app');
const getJson = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

let songs;
let chords;
let progress = load();
const statusOf = (n) => progress.songs[n] ?? 'new';

/* Path */

function pathScreen() {
  const next = nextSong(songs, statusOf);
  const done = songs.filter((s) => statusOf(s.number) === 'done').length;
  return [
    h('header', {},
      h('h1', {}, 'Path'),
      h('p', { class: 'muted' }, `${done} of ${songs.length} songs done`)),
    next && isReady(next) && h('a', { class: 'primary', href: `#/song/${next.number}` },
      `Next: ${next.title}`),
    h('ol', { class: 'path' }, songs.map((s) => pathRow(s, s === next))),
    backup(),
  ];
}

function pathRow(song, isNext) {
  const status = statusOf(song.number);
  const ready = isReady(song);
  const body = [
    h('span', { class: 'num' }, String(song.number)),
    h('span', { class: 'name' },
      h('strong', {}, song.title),
      h('span', { class: 'muted' }, song.artist)),
    h('span', { class: `status ${status}` },
      status !== 'new' ? STATUSES[status] : isNext ? 'Next' : ready ? '' : 'Coming soon'),
  ];
  const cls = `row${isNext ? ' next' : ''}`;
  return h('li', {}, ready
    ? h('a', { class: cls, href: `#/song/${song.number}` }, body)
    : h('div', { class: `${cls} locked` }, body));
}

function backup() {
  const message = h('p', { role: 'status' });
  const file = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async () => {
      if (!file.files[0]) return;
      try {
        const incoming = parseProgress(await file.files[0].text());
        if (!confirm('Replace the progress on this phone with this file?')) return;
        save(incoming);
        progress = incoming;
        render();
      } catch (err) {
        message.textContent = `Import failed. ${err.message}. Your progress is unchanged.`;
      } finally {
        file.value = '';
      }
    },
  });
  return h('section', { class: 'backup' },
    h('h2', {}, 'Backup'),
    h('p', { class: 'muted' }, 'Clearing browser data deletes your progress. Export a copy now and then.'),
    h('div', { class: 'buttons' },
      h('button', { onclick: exportProgress }, 'Export'),
      h('button', { onclick: () => file.click() }, 'Import')),
    file, message);
}

function exportProgress() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: `guitar-progress-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* Song */

function songScreen(song) {
  const fresh = newChords(songs, song.number);
  const cards = song.chords.flatMap((name) => {
    const card = chordCard(name, fresh.includes(name) ? 'New' : undefined);
    return name === 'F' ? [card, chordCard('Fmaj7', 'Easier than F')] : [card];
  });
  const slowest = slowestPair(progress, song.changes);
  const prev = songs.find((s) => s.number === song.number - 1);
  const next = songs.find((s) => s.number === song.number + 1);
  return [
    h('header', {},
      h('a', { class: 'back', href: '#/' }, '‹ Path'),
      h('h1', {}, `${song.number}. ${song.title}`),
      h('p', { class: 'muted' }, song.artist),
      song.capo > 0 && h('p', { class: 'capo' }, `Capo ${song.capo}`)),
    h('section', {},
      h('h2', {}, 'Changes in this song'),
      h('ul', { class: 'changes' }, song.changes.map((pair) => changeLink(song, pair)))),
    h('section', { class: 'grid', 'aria-label': 'Chords' }, cards),
    h('a', { class: 'primary', href: drillLink(song, slowest) }, `Drill ${slowest.join(' ↔ ')}`),
    howToRead(),
    strumming(song),
    song.note && h('p', { class: 'note' },
      song.verified === 'simplified' && h('strong', {}, 'Simplified. '), song.note),
    statusPicker(song),
    h('details', {},
      h('summary', {}, 'Where these chords come from'),
      h('ul', {}, song.source.map((s) => h('li', {}, s.startsWith('http')
        ? h('a', { href: s, rel: 'noreferrer', target: '_blank' }, new URL(s).hostname)
        : s)))),
    h('nav', { class: 'buttons', 'aria-label': 'Songs' },
      prev && h('a', { href: `#/song/${prev.number}` }, `‹ ${prev.title}`),
      next && isReady(next) && h('a', { href: `#/song/${next.number}` }, `${next.title} ›`)),
  ];
}

function howToRead() {
  return h('details', {},
    h('summary', {}, 'How to read the boxes'),
    h('ul', {}, [
      'The thick line at the top is the end of the fretboard. With a capo on, it is the capo.',
      'Each row below it is one fret, starting at the first.',
      'If a box starts higher up the neck, a label such as “5fr” beside it gives the fret of its top row.',
      'The upright lines are the strings, with the thickest on the left.',
      'Numbers are fingers: 1 index, 2 middle, 3 ring, 4 little.',
      '○ means play the string open. × means skip it.',
      'A bar across several strings means one finger presses them all.',
      'Tap a box to enlarge it.',
    ].map((line) => h('li', {}, line))));
}

const STRUM_BASIS = {
  chart: 'From a published chart.',
  order: 'Strokes from a published chart. The timing is an estimate, so check it against the recording.',
  starter: 'A simple starter: one down strum on each beat.',
};

function strumming(song) {
  const counts = ['1', '&', '2', '&', '3', '&', '4', '&'];
  const strokes = [...song.strum];
  const spoken = strokes.flatMap((s, i) => (s === '-' ? []
    : `${s === 'D' ? 'down' : 'up'} on ${i % 2 ? `the and of ${counts[i - 1]}` : counts[i]}`)).join(', ');
  return h('section', {},
    h('h2', {}, 'Strumming'),
    h('div', { class: 'strum', role: 'img', 'aria-label': spoken },
      strokes.map((s, i) => h('div', { class: i % 2 ? 'off' : 'beat' },
        h('span', { class: 'stroke' }, { D: '↓', U: '↑', '-': '' }[s]),
        h('span', { class: 'count' }, counts[i])))),
    h('p', { class: 'muted' }, STRUM_BASIS[song.strumBasis]));
}

function changeLink(song, pair) {
  const scores = scoresFor(progress, ...pair);
  return h('li', {}, h('a', { href: drillLink(song, pair) }, pair.join(' ↔ '),
    scores.length > 0 && h('span', { class: isPassed(scores) ? 'passed' : 'muted' },
      `${isPassed(scores) ? '✓ ' : ''}${bestOf(scores)}`)));
}

function drillFor(song, names) {
  const wanted = names.map(decodeURIComponent);
  const pair = drillPairs(song).find((p) => p.every((c, i) => c === wanted[i]));
  return pair && drillScreen({
    song, pair, progress, save: () => save(progress),
    chordBox: (name) => {
      const box = h('div', { class: 'box' });
      drawChord(box, chords[name]);
      return h('figure', { 'data-chord': name }, h('figcaption', {}, name), box);
    },
  });
}

function chordCard(name, flag) {
  const box = h('div', { class: 'box' });
  drawChord(box, chords[name], flag === 'New' ? '#ffc233' : '#ffffff');
  return h('button', { class: `card${flag === 'New' ? ' fresh' : ''}`, 'data-chord': name, onclick: () => enlarge(name) },
    h('span', { class: 'chord-name' }, name, flag && h('span', { class: 'flag' }, flag)),
    box);
}

function enlarge(name) {
  const box = h('div', { class: 'box' });
  const dialog = h('dialog', { onclick: () => dialog.close(), onclose: () => dialog.remove() },
    h('h2', {}, name), box, h('button', { class: 'wide' }, 'Close'));
  document.body.append(dialog);
  drawChord(box, chords[name]);
  dialog.showModal();
}

function statusPicker(song) {
  return h('fieldset', { class: 'picker' },
    h('legend', {}, 'My progress'),
    Object.entries(STATUSES).map(([value, label]) => h('label', {},
      h('input', {
        type: 'radio', name: 'status', value, checked: statusOf(song.number) === value,
        onchange: () => { progress.songs[song.number] = value; save(progress); },
      }),
      h('span', {}, label))));
}

/* Routing */

function render() {
  document.querySelector('dialog')?.close();
  stopDrill();
  const [, number, first, second] = location.hash.match(/^#\/song\/(\d+)(?:\/drill\/([^/]+)\/([^/]+))?$/) ?? [];
  const song = songs.find((s) => s.number === Number(number) && isReady(s));
  const drill = song && first && drillFor(song, [first, second]);
  app.replaceChildren(...(drill ? [drill] : song ? songScreen(song) : pathScreen()).filter(Boolean));
  keepAwake(Boolean(song));
  document.title = song ? `${song.title} · Chord practice` : 'Chord practice';
}

try {
  [songs, chords] = await Promise.all([getJson('data/songs.json'), getJson('data/chords.json')]);
  render();
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
} catch (err) {
  app.replaceChildren(h('p', { class: 'note' }, `Couldn’t load the app. ${err.message}`));
}
