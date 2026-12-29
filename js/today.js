import { label } from './chords.js';
import { h } from './dom.js';
import { pairKey, rankOf, scoresFor } from './scores.js';
import { isOpen, isReady, newChords, nextSong } from './songs.js';
import { playDrill } from './sound.js';
import { strumGuide, tempoLine } from './strum.js';

const ROUNDS = 4; // one-minute drills in a five-minute block, leaving time to set up and rate
const PLAY_SECONDS = 300;

export const localDate = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

const fill = (list) => Array.from({ length: ROUNDS }, (_, i) => list[i % list.length]);

// Fixed for the day, so rating a change doesn't reshuffle the list under you.
export function makePlan(progress, songs, now = new Date()) {
  const current = nextSong(progress, songs) ?? songs.findLast(isReady);
  const byRank = (list) => list.map((x, i) => [rankOf(progress, x.pair), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((r) => r[2]);
  const here = current.changes.map((pair) => ({ song: current.number, pair }));
  const fresh = newChords(songs, current.number);
  const withNew = here.filter((x) => x.pair.some((c) => fresh.includes(c)));
  const second = byRank(withNew.length ? withNew : here).slice(0, ROUNDS);

  const taken = new Set(second.map((x) => pairKey(...x.pair)));
  const tried = [];
  for (const s of songs.filter((x) => isOpen(progress, songs, x))) {
    for (const pair of s.changes) {
      const key = pairKey(...pair);
      if (taken.has(key) || !scoresFor(progress, ...pair).length) continue;
      taken.add(key);
      tried.push({ song: s.number, pair });
    }
  }
  const first = byRank(tried).slice(0, ROUNDS);
  return {
    date: localDate(now), at: now.toISOString(), song: current.number, hasNew: withNew.length > 0,
    weak: fill(first.length ? first : second), fresh: fill(second), played: false,
  };
}

function usable(plan, songs, now) {
  try {
    return plan.date === localDate(now) && songs.some((s) => s.number === plan.song && isReady(s))
      && !Number.isNaN(Date.parse(plan.at))
      && [plan.weak, plan.fresh].every((list) => list.length === ROUNDS && list.every((x) =>
        songs.find((s) => s.number === x.song).changes.some((p) => pairKey(...p) === pairKey(...x.pair))));
  } catch {
    return false; // missing, or from an older version of the songs
  }
}

export function planFor(progress, songs, now = new Date()) {
  if (!usable(progress.today, songs, now)) progress.today = makePlan(progress, songs, now);
  return progress.today;
}

// Marks each step done, counting ratings since the plan was made. Fmaj7 counts as F.
export function steps(progress, plan) {
  const used = {};
  return [...plan.weak, ...plan.fresh].map((x) => {
    const key = pairKey(...x.pair);
    used[key] = (used[key] ?? 0) + 1;
    const asEasy = x.pair.map((c) => (c === 'F' ? 'Fmaj7' : c));
    const lists = pairKey(...asEasy) === key ? [x.pair] : [x.pair, asEasy];
    const count = lists.flatMap((p) => scoresFor(progress, ...p)).filter((s) => s.at >= plan.at).length;
    return { ...x, done: count >= used[key] };
  });
}

export const todayLink = ({ song, pair }) => `#/song/${song}/drill/${pair.map(encodeURIComponent).join('/')}/today`;

// What to do after a drill: the next unfinished step.
export function nextStep(progress, plan) {
  const next = steps(progress, plan).find((s) => !s.done);
  if (next) return { href: todayLink(next), text: `Next: ${next.pair.map(label).join(' ↔ ')}` };
  return plan.played ? { href: '#/today', text: 'Session done' } : { href: '#/today/play', text: 'Next: play the song' };
}

export function todayScreen({ progress, songs, plan }) {
  const all = steps(progress, plan);
  const song = songs.find((s) => s.number === plan.song);
  const total = all.length + 1;
  const done = all.filter((s) => s.done).length + (plan.played ? 1 : 0);
  const next = nextStep(progress, plan);
  const tick = (isDone) => h('span', { class: 'tick', role: 'img', 'aria-label': isDone ? 'done' : 'to do' }, isDone ? '✓' : '○');
  const block = (title, items) => h('section', {},
    h('h2', {}, title, h('span', { class: 'muted' }, ' 5 min')),
    h('ol', { class: 'steps' }, items.map((s) => h('li', {},
      h('a', { href: todayLink(s), class: s.done ? 'done' : '' }, tick(s.done),
        h('strong', {}, s.pair.map(label).join(' ↔ ')),
        h('span', { class: 'muted' }, songs.find((x) => x.number === s.song).title))))));
  return [
    h('header', {},
      h('h1', {}, 'Today'),
      h('p', { class: 'muted' }, `15 minutes. ${done} of ${total} done.`)),
    done === total
      ? h('p', { class: 'note' }, h('strong', {}, 'Session done. 🤩 '), 'A new one is ready tomorrow.')
      : h('a', { class: 'primary', href: next.href }, done ? next.text : `Start: ${next.text.replace('Next: ', '')}`),
    block('Weakest changes', all.slice(0, ROUNDS)),
    block(plan.hasNew ? 'New chords' : `Changes in ${song.title}`, all.slice(ROUNDS)),
    h('section', {},
      h('h2', {}, 'Play the song', h('span', { class: 'muted' }, ' 5 min')),
      h('ol', { class: 'steps' }, h('li', {},
        h('a', { href: '#/today/play', class: plan.played ? 'done' : '' }, tick(plan.played), h('strong', {}, song.title),
          h('span', { class: 'muted' }, song.artist))))),
  ];
}

let cancel = () => {};
export const stopPlay = () => { cancel(); cancel = () => {}; };

export function playScreen({ song, plan, save, chordBoxes, extras, order }) {
  const panel = h('section', { class: 'play-panel' });
  const finish = () => {
    stopPlay();
    plan.played = true;
    save();
    location.hash = '#/today';
  };
  const ready = () => panel.replaceChildren(
    h('p', { class: 'how' }, 'Play along with the recording, or go through the changes at your own speed. Keep going when you fluff one.'),
    h('button', { class: 'primary start', onclick: run }, 'Start 5 minutes'));
  function run() {
    const sound = playDrill({ leadIn: 0, seconds: PLAY_SECONDS, bpm: null });
    const endsAt = Date.now() + PLAY_SECONDS * 1000;
    const clock = h('p', { class: 'clock small', role: 'timer' });
    const tick = () => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left) return;
      clearInterval(timer);
      cancel = sound.stop; // let the end beeps play out
      navigator.vibrate?.([200, 100, 200]);
      panel.replaceChildren(h('p', { class: 'cue', role: 'status' }, 'Time’s up'),
        h('button', { class: 'primary', onclick: finish }, 'Done'));
    };
    const timer = setInterval(tick, 250);
    cancel = () => { clearInterval(timer); sound.stop(); };
    panel.replaceChildren(clock, h('button', { class: 'wide', onclick: finish }, 'Finish early'));
    tick();
  }
  ready();
  return [
    h('header', {},
      h('a', { class: 'back', href: '#/today' }, '‹ Today'),
      h('h1', {}, song.title),
      extras),
    panel,
    order,
    h('section', { class: 'grid', 'aria-label': 'Chords' }, chordBoxes),
    h('section', {}, h('h2', {}, 'Strumming pattern'), strumGuide(song.strum),
      tempoLine(song)),
  ].filter(Boolean);
}
