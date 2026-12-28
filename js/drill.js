import { h } from './dom.js';
import { MAX_COUNT, PASS, addScore, bestOf, isPassed, removeLastScore, scoresFor, slowestPair } from './scores.js';
import { MAX_BPM, MIN_BPM, playDrill } from './sound.js';
import { trendChart } from './trend.js';

const LEAD_IN = 5;
const SECONDS = 60;

let cancel = () => {};
export const stopDrill = () => { cancel(); cancel = () => {}; };

export const drillLink = (song, [a, b]) =>
  `#/song/${song.number}/drill/${encodeURIComponent(a)}/${encodeURIComponent(b)}`;

// F is hard early on, so every change with F can also be drilled with Fmaj7.
const swap = (pair, from, to) => pair.map((c) => (c === from ? to : c));
export function drillPairs(song) {
  return song.changes.flatMap((p) => (p.includes('F') ? [p, swap(p, 'F', 'Fmaj7')] : [p]));
}

export function drillScreen({ song, pair, progress, save, chordBox }) {
  const [a, b] = pair;
  const panel = h('section', { class: 'drill-panel' });
  const root = h('div', { class: 'drill' },
    h('header', {},
      h('a', { class: 'back', href: `#/song/${song.number}` }, `‹ ${song.title}`),
      h('h1', {}, `${a} ↔ ${b}`),
      song.capo > 0 && h('p', { class: 'capo' }, `Capo ${song.capo}`)),
    h('div', { class: 'pair' }, chordBox(a), chordBox(b)),
    panel);
  const show = (phase, ...content) => {
    root.dataset.phase = phase;
    panel.replaceChildren(...content.flat().filter(Boolean));
  };
  const scores = () => scoresFor(progress, a, b);

  function ready() {
    const metronome = (progress.metronome ??= { on: false, bpm: 60 });
    const readout = h('output', {}, `${metronome.bpm} bpm`);
    const slider = h('input', {
      type: 'range', min: MIN_BPM, max: MAX_BPM, value: metronome.bpm, 'aria-label': 'Beats per minute',
      oninput: () => { metronome.bpm = Number(slider.value); readout.textContent = `${metronome.bpm} bpm`; },
      onchange: save,
    });
    const tempo = h('div', { class: 'tempo', hidden: !metronome.on }, slider, readout);
    const toggle = h('input', {
      type: 'checkbox', checked: metronome.on,
      onchange: () => { metronome.on = toggle.checked; tempo.hidden = !metronome.on; save(); },
    });
    show('ready',
      h('button', { class: 'primary start', onclick: run }, `Start ${SECONDS} seconds`),
      h('p', { class: 'muted' }, `You get ${LEAD_IN} seconds to pick up your guitar. Count each clean change. ${PASS} is a pass.`),
      h('label', { class: 'switch' }, toggle, 'Metronome'), tempo,
      hardChordOffer(), history());
  }

  function hardChordOffer() {
    const [from, to, text] = pair.includes('F') ? ['F', 'Fmaj7', 'F too hard? Drill it with Fmaj7']
      : pair.includes('Fmaj7') && !song.chords.includes('Fmaj7') ? ['Fmaj7', 'F', 'Ready for the full F?'] : [];
    return from && h('a', { class: 'link-button', href: drillLink(song, swap(pair, from, to)) }, text);
  }

  function history() {
    const all = scores();
    if (!all.length) return null;
    const change = all.length > 1 && all.at(-1).count - all.at(-2).count;
    return h('div', { class: 'history' },
      h('p', { class: 'best' }, `Best ${bestOf(all)}`, isPassed(all) && h('span', { class: 'passed' }, '✓ Passed')),
      all.length > 1 && h('p', { class: 'muted' },
        change === 0 ? 'Same as last time' : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} on the time before`),
      all.length > 1 && trendChart(all),
      h('details', {}, h('summary', {}, 'All scores'),
        h('ol', { class: 'scores', reversed: true }, all.toReversed().map((s) =>
          h('li', {}, `${s.count} on ${new Date(s.at).toLocaleDateString()}`)))));
  }

  function run() {
    const { on, bpm } = progress.metronome;
    const silence = playDrill({ leadIn: LEAD_IN, seconds: SECONDS, bpm: on ? bpm : null });
    const startsAt = performance.now() + LEAD_IN * 1000;
    const label = h('p', { class: 'cue' });
    const clock = h('p', { class: 'clock', role: 'timer' });
    const tick = () => {
      const elapsed = (performance.now() - startsAt) / 1000;
      if (elapsed >= SECONDS) {
        clearInterval(timer);
        cancel = silence; // let the end beeps play out
        navigator.vibrate?.([200, 100, 200]);
        enter();
        return;
      }
      root.dataset.phase = elapsed < 0 ? 'lead' : 'run';
      label.textContent = elapsed < 0 ? 'Get ready' : 'Go';
      clock.textContent = Math.ceil(elapsed < 0 ? -elapsed : SECONDS - elapsed);
    };
    const timer = setInterval(tick, 100);
    cancel = () => { clearInterval(timer); silence(); };
    show('lead', label, clock, h('button', { class: 'wide', onclick: () => { stopDrill(); ready(); } }, 'Stop'));
    tick();
  }

  function enter() {
    const input = h('input', {
      type: 'number', inputmode: 'numeric', min: 0, max: MAX_COUNT, step: 1, required: true, id: 'count',
    });
    show('enter',
      h('form', {
        class: 'entry',
        onsubmit: (e) => {
          e.preventDefault();
          addScore(progress, a, b, Number(input.value));
          save();
          result();
        },
      },
      h('label', { for: 'count' }, 'How many clean changes?'), input,
      h('button', { class: 'primary' }, 'Save')),
      h('button', { class: 'wide', onclick: () => { stopDrill(); ready(); } }, 'Don’t save'));
    input.focus();
  }

  function result() {
    const all = scores();
    const { count } = all.at(-1);
    const earlier = bestOf(all.slice(0, -1));
    const next = slowestPair(progress, song.changes);
    const headline = count >= PASS && !(earlier >= PASS) ? 'Passed!'
      : earlier !== null && count > earlier ? 'New best' : 'Saved';
    show('result',
      h('p', { class: 'cue', role: 'status' }, headline),
      h('p', { class: 'clock' }, String(count)),
      h('button', { class: 'primary', onclick: () => { stopDrill(); run(); } }, 'Go again'),
      !next.every((c) => pair.includes(c)) && h('a', { class: 'link-button', href: drillLink(song, next) },
        `Next: ${next.join(' ↔ ')}`),
      history(),
      h('button', {
        class: 'wide',
        onclick: () => { removeLastScore(progress, a, b); save(); stopDrill(); ready(); },
      }, 'Wrong number? Delete this score'));
  }

  ready();
  return root;
}
