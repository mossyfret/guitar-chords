import { drawChord, label } from './chords.js';
import { h } from './dom.js';
import { drillLink, drillPairs, drillScreen, stopDrill } from './drill.js';
import { IN_A_ROW, UNLOCK, bestOf, faceFor, isCleared, isComplete, scoresFor, streakOf, weakestPair } from './scores.js';
import { inOrder, isEarly, isOpen, isReady, newChords, nextSong, openedBy, songCleared, songComplete } from './songs.js';
import { goOffline } from './offline.js';
import { isSixEight, strumGuide, tempoLine } from './strum.js';
import { orderGuide, stopTogether, togetherLink, togetherScreen } from './together.js';
import { nextStep, planFor, playScreen, stopPlay, todayScreen } from './today.js';
import { keepAwake } from './wake.js';
import { load, parseProgress, save, unsaved } from './store.js';

const app = document.querySelector('#app');
const getJson = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

let songs;
let chords;
let progress = load();

const NAG_AFTER = 20; // ratings since the last backup

function tabs(current) {
  return h('nav', { class: 'tabs', 'aria-label': 'Screens' }, [['#/today', 'Today'], ['#/', 'Path']].map(([href, text]) =>
    h('a', { href, 'aria-current': text === current ? 'page' : undefined }, text)));
}

function nag() {
  const count = unsaved(progress);
  return count >= NAG_AFTER && h('div', { class: 'note nag' },
    h('p', {}, h('strong', {}, 'Back up your progress. '), `${count} ratings exist only on this phone.`),
    h('button', { onclick: exportProgress }, 'Export now'));
}

// What to set up before playing.
const setUp = (song) => song.capo > 0 && h('p', { class: 'capo' }, `Capo ${song.capo}`);

/* Path */

function pathScreen() {
  const next = nextSong(progress, songs);
  const done = songs.filter((s) => songComplete(progress, s)).length;
  return [
    tabs('Path'),
    nag(),
    h('header', {},
      h('h1', {}, 'Path'),
      h('p', { class: 'muted' }, `${done} of ${songs.length} songs complete`)),
    next && h('a', { class: 'primary', href: `#/song/${next.number}` },
      `Next: ${next.title}`),
    h('p', { class: 'muted' }, 'Get 😎 on every change to unlock the next song. Get 🤩 three times in a row on every change to complete one. 🎁 marks a bonus song, which opens as soon as you know all its chords.'),
    h('ol', { class: 'path' }, inOrder(songs).map((s) => pathRow(s, s === next))),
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
          : song.bonus ? ['learning', 'Open']
            : isEarly(progress, songs, song) ? ['learning', 'Open early']
              : started ? ['learning', 'Learning']
                : ['', isNext ? 'Next' : ''];
  const body = [
    h('span', { class: 'num' }, song.bonus ? h('span', { role: 'img', 'aria-label': 'Bonus' }, '🎁') : String(song.number)),
    h('span', { class: 'name' },
      h('strong', {}, song.title),
      h('span', { class: 'muted' }, song.artist, song.style === 'fingerpicking' && ' · fingerpicking')),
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
    h('p', { class: 'muted' }, 'Clearing browser data deletes your progress. Export a copy to keep it safe.'),
    h('div', { class: 'buttons' },
      h('button', { onclick: exportProgress }, 'Export'),
      h('button', { onclick: () => file.click() }, 'Import')),
    file, message);
}

function exportProgress() {
  progress.exportedAt = new Date().toISOString();
  const url = URL.createObjectURL(new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: `guitar-progress-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  save(progress);
  render();
}

/* Song */

function songScreen(song) {
  const weakest = weakestPair(progress, song.changes);
  const order = inOrder(songs);
  const prev = order[order.indexOf(song) - 1];
  const next = order[order.indexOf(song) + 1];
  return [
    h('header', {},
      h('a', { class: 'back', href: '#/' }, '‹ Path'),
      h('h1', {}, song.bonus ? song.title : `${song.number}. ${song.title}`),
      h('p', { class: 'muted' }, song.artist, song.style === 'fingerpicking' && ' · fingerpicking'),
      (song.bonus || isEarly(progress, songs, song)) && h('p', { class: 'bonus-tag' }, `${song.bonus ? '🎁 Bonus' : 'Open early'}: you know these chords`),
      setUp(song)),
    h('section', {},
      h('h2', {}, 'Chord changes in this song'),
      h('ul', { class: 'changes' }, song.changes.map((pair) => changeLink(song, pair))),
      h('p', { class: 'muted goal' }, goalText(song))),
    h('section', { class: 'grid', 'aria-label': 'Chords' }, songCards(song)),
    h('a', { class: 'primary', href: drillLink(song, weakest) }, `Drill ${weakest.map(label).join(' ↔ ')}`),
    howToRead(),
    together(song),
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

// The chord order is always there to read. The play-along opens once every change is cleared.
const canPlayThrough = (song) => Boolean(song.form) && songCleared(progress, song);

function together(song) {
  return song.form && h('section', {},
    h('h2', {}, 'Put it together'),
    canPlayThrough(song)
      ? h('a', { class: 'link-button together-link', href: togetherLink(song) }, 'Play it through')
      : h('p', { class: 'muted' }, 'Get 😎 on every change to open the play-along.'),
    orderGuide(song));
}

function chordFigure(name) {
  const box = h('div', { class: 'box' });
  drawChord(box, chords[name]);
  return h('figure', { 'data-chord': name }, h('figcaption', {}, label(name)), box);
}

function playThrough(song) {
  // Until every change with the real F is cleared, show the easier shape.
  const easyF = song.changes.some((p) => p.includes('F') && (bestOf(scoresFor(progress, ...p)) ?? 0) < UNLOCK);
  return togetherScreen({ song, progress, save: () => save(progress), chordBox: chordFigure, extras: setUp(song), easyF });
}

function songCards(song) {
  const fresh = newChords(songs, song.number);
  const known = new Set(songs.filter((s) => s.number < song.number).flatMap((s) => s.chords.map(label)));
  return song.chords.flatMap((name) => {
    const card = chordCard(name, !fresh.includes(name) ? undefined : known.has(label(name)) ? 'New shape' : 'New');
    return name === 'F' ? [card, chordCard('Fmaj7', 'Easier than F')] : [card];
  });
}

function howToRead() {
  return h('details', {},
    h('summary', {}, 'How to read the boxes'),
    h('ul', {}, [
      'The thick line at the top is the nut (the end of the fretboard). With a capo on, it is the capo.',
      'Each row below it is one fret, starting at the first.',
      'If a box starts higher up the neck, a label such as “5fr” beside it gives the fret of its top row.',
      'The upright lines are the strings, with the thickest on the left.',
      'Numbers are fingers: 1 index, 2 middle, 3 ring, 4 little.',
      '○ is an open string: play it without pressing. × is a muted string: skip it.',
      'A bar across several strings is a barre: one finger presses them all.',
      'Tap a box to enlarge it.',
    ].map((line) => h('li', {}, line))));
}

const STRUM_BASIS = {
  chart: 'From a published chart.',
  order: 'Strokes from a published chart. The timing is an estimate, so check it against the recording.',
  starter: 'A simple starter: one downstroke on each beat.',
};

function strumming(song) {
  return h('section', {},
    h('h2', {}, 'Strumming pattern'),
    song.style === 'fingerpicking' && h('p', { class: 'muted' }, 'The record is fingerpicked. Strum it until the changes are solid.'),
    strumGuide(song.strum),
    h('p', { class: 'muted' }, song.strumBasis === 'starter' && isSixEight(song.strum) ? 'A simple starter: even downstrokes.' : STRUM_BASIS[song.strumBasis]),
    tempoLine(song));
}

function changeLink(song, pair) {
  const scores = scoresFor(progress, ...pair);
  return h('li', {}, h('a', { href: drillLink(song, pair) }, pair.map(label).join(' ↔ '),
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
  return `${cleared} of ${total} changes at 😎 or better.${following && isReady(following) && !following.bonus && !song.bonus && !isEarly(progress, songs, song) ? ` Get them all to unlock ${following.title}.` : ''}`;
}

function drillFor(song, names, inSession) {
  const wanted = names.map(decodeURIComponent);
  const pair = drillPairs(song).find((p) => p.every((c, i) => c === wanted[i]));
  return pair && drillScreen({
    song, pair, progress, save: () => save(progress), extras: setUp(song),
    back: inSession ? { href: '#/today', text: 'Today' } : { href: `#/song/${song.number}`, text: song.title },
    following: () => {
      if (inSession) return { ...nextStep(progress, planFor(progress, songs)), main: true };
      const next = weakestPair(progress, song.changes);
      return next.every((c) => pair.includes(c)) ? null
        : { href: drillLink(song, next), text: `Next: ${next.map(label).join(' ↔ ')}` };
    },
    unlocked: () => {
      const next = nextSong(progress, songs);
      return songCleared(progress, song) && !next?.bonus && next?.number > song.number ? next : null;
    },
    bonus: () => (songCleared(progress, song) ? openedBy(progress, songs, song) : []),
    completed: () => songComplete(progress, song),
    together: () => (canPlayThrough(song) ? togetherLink(song) : null),
    chordBox: chordFigure,
  });
}

function chordCard(name, flag) {
  const box = h('div', { class: 'box' });
  const fresh = flag?.startsWith('New');
  drawChord(box, chords[name], fresh ? '#ffc233' : '#ffffff');
  return h('button', { class: `card${fresh ? ' fresh' : ''}`, 'data-chord': name, onclick: () => enlarge(name) },
    h('span', { class: 'chord-name' }, label(name), flag && h('span', { class: 'flag' }, flag)),
    box);
}

function enlarge(name) {
  const box = h('div', { class: 'box' });
  const dialog = h('dialog', { onclick: () => dialog.close(), onclose: () => dialog.remove() },
    h('h2', {}, label(name)), box, h('button', { class: 'wide' }, 'Close'));
  document.body.append(dialog);
  drawChord(box, chords[name]);
  dialog.showModal();
}

/* Routing */

function render() {
  document.querySelector('dialog')?.close();
  stopDrill();
  stopTogether();
  stopPlay();
  const session = location.hash.match(/^#\/today(\/play)?$/);
  if (session) return renderToday(Boolean(session[1]));
  const [, number, first, second, inSession] = location.hash
    .match(/^#\/song\/(\d+)(?:\/together|\/drill\/([^/]+)\/([^/]+?)(\/today)?)?$/) ?? [];
  const song = songs.find((s) => s.number === Number(number) && isOpen(progress, songs, s));
  const whole = /^#\/song\/\d+\/together$/.test(location.hash);
  const drill = whole ? song && canPlayThrough(song) && playThrough(song) : song && first && drillFor(song, [first, second], Boolean(inSession));
  app.replaceChildren(...(drill ? [drill] : song ? songScreen(song) : pathScreen()).filter(Boolean));
  keepAwake(Boolean(song));
  document.title = song ? `${song.title} · Chord practice` : 'Chord practice';
}

function renderToday(playing) {
  const plan = planFor(progress, songs);
  save(progress);
  const song = songs.find((s) => s.number === plan.song);
  app.replaceChildren(...(playing
    ? playScreen({ song, plan, save: () => save(progress), chordBoxes: songCards(song), extras: setUp(song), order: together(song) })
    : [tabs('Today'), nag(), ...todayScreen({ progress, songs, plan })]).filter(Boolean));
  keepAwake(playing);
  document.title = 'Today · Chord practice';
}

try {
  [songs, chords] = await Promise.all([getJson('data/songs.json'), getJson('data/chords.json')]);
  render();
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  navigator.storage?.persist?.(); // asks the browser not to clear progress when space is short
  goOffline();
} catch (err) {
  app.replaceChildren(h('p', { class: 'note' }, `Couldn’t load the app. ${err.message}`));
}
