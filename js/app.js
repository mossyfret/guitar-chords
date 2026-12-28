import { drawChord } from './chords.js';
import { h } from './dom.js';
import { drillLink, drillPairs, drillScreen, stopDrill } from './drill.js';
import { IN_A_ROW, bestOf, faceFor, isCleared, isComplete, scoresFor, streakOf, weakestPair } from './scores.js';
import { isOpen, isReady, newChords, nextSong, songCleared, songComplete } from './songs.js';
import { strumGuide } from './strum.js';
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

/* Path */

function pathScreen() {
  const next = nextSong(progress, songs);
  const done = songs.filter((s) => songComplete(progress, s)).length;
  return [
    h('header', {},
      h('h1', {}, 'Path'),
      h('p', { class: 'muted' }, `${done} of ${songs.length} songs complete`)),
    next && h('a', { class: 'primary', href: `#/song/${next.number}` },
      `Next: ${next.title}`),
    h('p', { class: 'muted' }, 'Get 😎 on every change to unlock the next song. Get 🤩 three times in a row on every change to complete one.'),
    h('ol', { class: 'path' }, songs.map((s) => pathRow(s, s === next))),
    backup(),
  ];
}

function pathRow(song, isNext) {
  const open = isOpen(progress, songs, song);
  const started = song.changes.some((p) => scoresFor(progress, ...p).length);
  const [kind, text] = !isReady(song) ? ['', 'Coming soon']
    : !open ? ['', '🔒 Locked']
      : songComplete(progress, song) ? ['done', '🤩 Complete']
        : songCleared(progress, song) ? ['cleared', '😎 Cleared']
          : started ? ['learning', 'Learning'] : ['', isNext ? 'Next' : ''];
  const body = [
    h('span', { class: 'num' }, String(song.number)),
    h('span', { class: 'name' },
      h('strong', {}, song.title),
      h('span', { class: 'muted' }, song.artist)),
    h('span', { class: `status ${kind}` }, text),
  ];
  const cls = `row${isNext ? ' next' : ''}`;
  return h('li', {}, open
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
  const weakest = weakestPair(progress, song.changes);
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
      h('ul', { class: 'changes' }, song.changes.map((pair) => changeLink(song, pair))),
      h('p', { class: 'muted goal' }, goalText(song))),
    h('section', { class: 'grid', 'aria-label': 'Chords' }, cards),
    h('a', { class: 'primary', href: drillLink(song, weakest) }, `Drill ${weakest.join(' ↔ ')}`),
    howToRead(),
    strumming(song),
    song.note && h('p', { class: 'note' },
      song.verified === 'simplified' && h('strong', {}, 'Simplified. '), song.note),
    h('details', {},
      h('summary', {}, 'Where these chords come from'),
      h('ul', {}, song.source.map((s) => h('li', {}, s.startsWith('http')
        ? h('a', { href: s, rel: 'noreferrer', target: '_blank' }, new URL(s).hostname)
        : s)))),
    h('nav', { class: 'buttons', 'aria-label': 'Songs' },
      prev && h('a', { href: `#/song/${prev.number}` }, `‹ ${prev.title}`),
      next && isOpen(progress, songs, next) && h('a', { href: `#/song/${next.number}` }, `${next.title} ›`)),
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
  return h('section', {},
    h('h2', {}, 'Strumming'),
    strumGuide(song.strum),
    h('p', { class: 'muted' }, STRUM_BASIS[song.strumBasis]),
    h('p', {}, 'Song speed: ', h('strong', {}, `about ${song.bpm} bpm`)));
}

function changeLink(song, pair) {
  const scores = scoresFor(progress, ...pair);
  return h('li', {}, h('a', { href: drillLink(song, pair) }, pair.join(' ↔ '),
    scores.length > 0 && (() => {
      const best = faceFor(bestOf(scores));
      const stars = isComplete(scores) ? IN_A_ROW : streakOf(scores);
      return h('span', {
        role: 'img', 'aria-label': `best: ${best.label}${stars ? `, ${stars} in a row` : ''}`,
      }, stars ? '🤩'.repeat(stars) : best.face);
    })()));
}

function goalText(song) {
  const total = song.changes.length;
  const following = songs.find((s) => s.number === song.number + 1);
  if (songComplete(progress, song)) return 'Song complete. 🤩';
  if (songCleared(progress, song)) {
    const full = song.changes.filter((p) => isComplete(scoresFor(progress, ...p))).length;
    return `${full} of ${total} changes complete. Each one needs 🤩 three times in a row.`;
  }
  const cleared = song.changes.filter((p) => isCleared(progress, p)).length;
  return `${cleared} of ${total} changes at 😎 or better.${isReady(following) ? ` Get them all to unlock ${following.title}.` : ''}`;
}

function drillFor(song, names) {
  const wanted = names.map(decodeURIComponent);
  const pair = drillPairs(song).find((p) => p.every((c, i) => c === wanted[i]));
  return pair && drillScreen({
    song, pair, progress, save: () => save(progress),
    unlocked: () => {
      const next = nextSong(progress, songs);
      return songCleared(progress, song) && next?.number > song.number ? next : null;
    },
    completed: () => songComplete(progress, song),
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

/* Routing */

function render() {
  document.querySelector('dialog')?.close();
  stopDrill();
  const [, number, first, second] = location.hash.match(/^#\/song\/(\d+)(?:\/drill\/([^/]+)\/([^/]+))?$/) ?? [];
  const song = songs.find((s) => s.number === Number(number) && isOpen(progress, songs, s));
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
