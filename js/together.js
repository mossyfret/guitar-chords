import { label } from './chords.js';
import { h } from './dom.js';
import { MAX_BPM, MIN_BPM, playDrill, soundClock } from './sound.js';
import { slotsPerBeat, strumGuide } from './strum.js';

const SETTLE = 3; // seconds to get your hand in place before the count-in
const AT_LEAST = 90; // seconds. Always ends on a whole round

const STEPS = [
  { name: 'One strum', how: 'Strum once at the start of each bar, and once when the chord changes. Let it ring while you get to the next one.' },
  { name: 'Full pattern', how: 'Play the whole strumming pattern, slowly. If you fluff a chord, keep your hand moving and catch the next one.' },
  { name: 'Song speed', how: 'The whole pattern at the speed of the record. When this holds together, play along with the real thing.' },
];

let cancel = () => {};
export const stopTogether = () => { cancel(); cancel = () => {}; };

export const togetherLink = (song) => `#/song/${song.number}/together`;
export const beatsPerBar = (song) => song.strum.length / slotsPerBeat(song.strum);

export function lengthText(beats, perBar) {
  const [n, unit] = beats % perBar ? [beats, 'beat'] : [beats / perBar, 'bar'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

// Every chord in order with the beat it starts on, for so many rounds of the sections.
export function timeline(sections, rounds = 1) {
  let start = 0;
  return Array.from({ length: rounds }, () => sections).flat().flatMap((section) =>
    section.play.map(([chord, beats], index) => {
      const step = { section, index, chord, start };
      start += beats;
      return step;
    }));
}

// The chord on this beat, the next different one, and how many beats until it.
export function whereAt(line, beat) {
  const i = line.findLastIndex((s) => s.start <= beat);
  const next = line.slice(i + 1).find((s) => s.chord !== line[i].chord);
  return { step: line[i], next: next?.chord ?? null, beatsLeft: next ? next.start - beat : null };
}

const strip = (section, perBar, name = (c) => c) => h('ol', { class: 'order' }, section.play.map(([chord, beats]) =>
  h('li', {}, h('strong', {}, label(name(chord))), h('span', {}, lengthText(beats, perBar)))));

export function orderGuide(song) {
  const perBar = beatsPerBar(song);
  return [
    ...song.form.sections.flatMap((s) => [h('h3', {}, s.name), strip(s, perBar)]),
    h('p', { class: 'muted' }, song.form.sections.length > 1 ? 'Repeat each part as the song does. ' : 'Repeat it all the way through. ',
      song.form.basis === 'chart' ? 'Order and lengths are from published charts.'
        : 'The order is from published charts. The lengths are worked out, so check them against the record.'),
  ];
}

export function togetherScreen({ song, progress, save, chordBox, extras, easyF }) {
  const perBar = beatsPerBar(song);
  const { sections } = song.form;
  const name = (chord) => (easyF && chord === 'F' ? 'Fmaj7' : chord);
  const parts = sections.length > 1 ? [...sections.map((s) => [s.name, [s]]), ['All', sections]] : [[sections[0].name, sections]];
  let part = 0;
  let step = 0;

  const panel = h('section', { class: 'drill-panel' });
  const slots = ['Now', 'Next'].map((text) => h('div', { class: 'slot' }, h('p', { class: 'slot-name' }, text), h('div', {})));
  const root = h('div', { class: 'drill together' },
    h('header', {},
      h('a', { class: 'back', href: `#/song/${song.number}` }, `‹ ${song.title}`),
      h('h1', {}, 'Put it together'),
      extras),
    h('div', { class: 'pair' }, slots),
    panel);
  const drawn = [new Map(), new Map()];
  const put = (i, chord) => {
    const holder = slots[i].lastChild;
    if (!chord) return holder.replaceChildren();
    if (!drawn[i].has(chord)) drawn[i].set(chord, chordBox(name(chord)));
    const box = drawn[i].get(chord);
    box.classList.toggle('now', i === 0);
    if (holder.firstChild !== box) holder.replaceChildren(box);
  };
  const show = (phase, ...content) => {
    root.dataset.phase = phase;
    panel.replaceChildren(...content.flat().filter(Boolean));
  };

  const slowBpm = () => progress.together?.[song.number]
    ?? Math.max(MIN_BPM, Math.round((song.bpm * 0.6) / 5) * 5);
  const bpmNow = () => (step === 2 ? song.bpm : slowBpm());

  const picker = (legend, id, names, chosen, choose) => h('fieldset', { class: 'picker modes' },
    h('legend', { class: 'sr-only' }, legend),
    names.map((text, i) => h('label', {},
      h('input', {
        type: 'radio', name: id, value: String(i), checked: i === chosen,
        onchange: () => { choose(i); ready(); root.querySelector(`input[name=${id}][value="${i}"]`).focus(); },
      }),
      h('span', {}, text))));

  function tempo() {
    if (step === 2) return h('p', { class: 'muted' }, `${song.bpm} bpm (beats per minute)`);
    const readout = h('output', {}, `${slowBpm()} bpm`);
    const move = (by) => () => {
      (progress.together ??= {})[song.number] = Math.min(MAX_BPM, Math.max(MIN_BPM, slowBpm() + by));
      readout.textContent = `${slowBpm()} bpm`;
      save();
    };
    return h('div', { class: 'tempo' }, h('button', { onclick: move(-5) }, 'Slower'), readout, h('button', { onclick: move(5) }, 'Faster'));
  }

  function ready() {
    const line = timeline(parts[part][1]);
    put(0, line[0].chord);
    put(1, whereAt(line, 0).next);
    show('ready',
      picker('Step', 'step', STEPS.map((s, i) => `${i + 1}. ${s.name}`), step, (i) => { step = i; }),
      parts.length > 1 && picker('Part of the song', 'part', parts.map(([text]) => text), part, (i) => { part = i; }),
      h('p', { class: 'how' }, STEPS[step].how),
      h('button', { class: 'primary start', onclick: run }, 'Start'),
      tempo(),
      parts[part][1].flatMap((s) => [parts[part][1].length > 1 && h('h3', {}, s.name), strip(s, perBar, name)]),
      step > 0 && strumGuide(song.strum));
  }

  function run() {
    const bpm = bpmNow();
    const chosen = parts[part][1];
    const round = chosen.flatMap((s) => s.play).reduce((sum, [, beats]) => sum + beats, 0);
    const rounds = Math.ceil((AT_LEAST * bpm) / 60 / round);
    const line = timeline(chosen, rounds);
    const seconds = (round * rounds * 60) / bpm;
    const accents = new Set(line.filter((s, i) => i && s.chord !== line[i - 1].chord).map((s) => s.start));
    const leadIn = SETTLE + (perBar * 60) / bpm;
    const sound = playDrill({ leadIn, seconds, bpm, accents, countIn: perBar });
    const clock = soundClock(sound, leadIn);

    const guide = strumGuide(step ? song.strum : `D${'-'.repeat(song.strum.length - 1)}`);
    const strokes = [...guide.querySelectorAll('.strum > div')];
    const strips = new Map(chosen.map((s) => [s, strip(s, perBar, name)]));
    const cue = h('p', { class: 'cue' });
    const title = h('h3', {});
    const holder = h('div', {});
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    const place = ({ section, index }) => {
      const list = strips.get(section);
      if (holder.firstChild !== list) holder.replaceChildren(list);
      [...list.children].forEach((li, i) => li.classList.toggle('now', i === index));
      set(title, chosen.length > 1 ? section.name : '');
    };
    const tick = () => {
      const elapsed = clock();
      if (elapsed >= seconds) {
        clearInterval(timer);
        cancel = sound.stop; // let the end beeps play out
        navigator.vibrate?.([200, 100, 200]);
        done();
        return;
      }
      const beats = (elapsed * bpm) / 60 + 1e-6;
      const lead = beats < 0;
      root.dataset.phase = lead ? 'lead' : 'run';
      const at = whereAt(line, lead ? 0 : Math.floor(beats));
      put(0, at.step.chord);
      put(1, at.next);
      place(at.step);
      if (lead) {
        const count = Math.ceil(-beats);
        set(cue, count > perBar ? `Get ready on ${label(name(at.step.chord))}` : `${label(name(at.step.chord))} in ${count}`);
        return;
      }
      const slot = Math.floor(beats * slotsPerBeat(song.strum)) % song.strum.length;
      strokes.forEach((el, i) => el.classList.toggle('now', i === slot));
      set(cue, at.next && at.beatsLeft <= perBar ? `${label(name(at.next))} in ${at.beatsLeft}` : `Play ${label(name(at.step.chord))}`);
    };
    const timer = setInterval(tick, 30);
    cancel = () => { clearInterval(timer); sound.stop(); };
    show('lead', cue, title, holder, guide, h('button', { class: 'wide', onclick: () => { stopTogether(); ready(); } }, 'Stop'));
    tick();
  }

  function done() {
    const last = step === STEPS.length - 1;
    show('result',
      h('p', { class: 'cue', role: 'status' }, 'You got to the end'),
      h('p', { class: 'how' }, last ? 'Now put the record on and play along.' : 'Messy is fine. If your hand kept moving, go on to the next step.'),
      last ? h('a', { class: 'primary', href: `#/song/${song.number}` }, 'Back to the song')
        : h('button', { class: 'primary', onclick: () => { stopTogether(); step += 1; ready(); } }, `Next: ${STEPS[step + 1].name}`),
      h('button', { class: 'wide', onclick: () => { stopTogether(); run(); } }, 'Go again'),
      h('button', { class: 'wide', onclick: () => { stopTogether(); ready(); } }, 'Change step or speed'));
  }

  ready();
  return root;
}
