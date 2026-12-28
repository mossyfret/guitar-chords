import { h } from './dom.js';
import { MAX_COUNT, PASS, addScore, bestOf, isPassed, removeLastScore, scoresFor, slowestPair } from './scores.js';
import { MAX_BPM, MIN_BPM, clickTimes, playDrill, position } from './sound.js';
import { strumGuide } from './strum.js';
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
  const boxes = pair.map((name) => chordBox(name));
  const root = h('div', { class: 'drill' },
    h('header', {},
      h('a', { class: 'back', href: `#/song/${song.number}` }, `‹ ${song.title}`),
      h('h1', {}, `${a} ↔ ${b}`),
      song.capo > 0 && h('p', { class: 'capo' }, `Capo ${song.capo}`)),
    h('div', { class: 'pair' }, boxes),
    panel);
  // Lights the chord to play. Pass null to clear.
  const light = (current) => boxes.forEach((box, i) => {
    box.classList.toggle('now', i === current);
    box.classList.toggle('waiting', current !== null && i !== current);
  });
  const show = (phase, ...content) => {
    root.dataset.phase = phase;
    if (phase !== 'lead') light(null);
    panel.replaceChildren(...content.flat().filter(Boolean));
  };
  const scores = () => scoresFor(progress, a, b);

  function ready() {
    const metronome = (progress.metronome ??= { on: false, bpm: 60 });
    const strum = (progress.drillMode ??= 'strum') === 'strum';
    show('ready',
      modePicker(),
      strum && strumGuide(song.strum),
      h('p', { class: 'how' }, strum
        ? `Play the whole pattern on ${a}, then the whole pattern on ${b}, and keep swapping. The lit box shows which chord to play.`
        : `Strum ${a} once, switch, strum ${b} once, switch back. Go as fast as you can cleanly.`),
      !strum && h('p', { class: 'how' }, h('strong', {}, 'Count your switches in your head. '),
        `${a} to ${b} is 1, back to ${a} is 2. Skip any that buzz. When the time is up, type in your total. ${PASS} is a pass.`),
      h('button', { class: 'primary start', onclick: run }, `Start ${SECONDS} seconds`),
      h('p', { class: 'muted' }, `You get ${LEAD_IN} seconds to pick up your guitar.`),
      tempoControl(metronome, strum),
      hardChordOffer(), !strum && history());
  }

  function modePicker() {
    return h('fieldset', { class: 'picker modes' }, h('legend', { class: 'sr-only' }, 'Drill type'),
      [['strum', 'Strum along'], ['speed', 'Speed test']].map(([value, text]) => h('label', {},
        h('input', {
          type: 'radio', name: 'mode', value, checked: progress.drillMode === value,
          onchange: () => {
            progress.drillMode = value;
            save();
            ready();
            root.querySelector(`input[value=${value}]`).focus();
          },
        }),
        h('span', {}, text))));
  }

  function tempoControl(metronome, strum) {
    const readout = h('output', {}, `${metronome.bpm} bpm`);
    const step = (by) => () => {
      metronome.bpm = Math.min(MAX_BPM, Math.max(MIN_BPM, metronome.bpm + by));
      readout.textContent = `${metronome.bpm} bpm`;
      save();
    };
    const tempo = h('div', { class: 'tempo', hidden: !strum && !metronome.on },
      h('button', { onclick: step(-5) }, 'Slower'), readout, h('button', { onclick: step(5) }, 'Faster'));
    if (strum) return tempo; // strumming in time always needs the beat
    const toggle = h('input', {
      type: 'checkbox', checked: metronome.on,
      onchange: () => { metronome.on = toggle.checked; tempo.hidden = !metronome.on; save(); },
    });
    return [h('label', { class: 'switch' }, toggle, 'Metronome: switch on every click'), tempo,
      h('p', { class: 'muted' }, `With the metronome on, you need 65 bpm or faster to reach ${PASS}.`)];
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
    const strum = progress.drillMode === 'strum';
    const bpm = strum || progress.metronome.on ? progress.metronome.bpm : null;
    const beatsPerChord = strum ? 4 : 1;
    const sound = playDrill({ leadIn: LEAD_IN, seconds: SECONDS, bpm, beatsPerChord });
    let startsAt = performance.now() + LEAD_IN * 1000;
    let synced = false;
    const guide = strum && strumGuide(song.strum);
    const slots = guide ? [...guide.querySelectorAll('.strum > div')] : [];
    const cue = h('p', { class: 'cue' });
    const clock = h('p', { class: 'clock', role: 'timer' });
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    const tick = () => {
      let elapsed = (performance.now() - startsAt) / 1000;
      if (!synced && elapsed > -1) {
        // Sound starts a little late on some phones. Shift the picture to match it.
        synced = true;
        const heard = sound.elapsed();
        if (heard !== null && Math.abs(elapsed - heard) < 1) {
          startsAt += (elapsed - heard) * 1000;
          elapsed = heard;
        }
      }
      if (elapsed >= SECONDS) {
        clearInterval(timer);
        cancel = sound.stop; // let the end beeps play out
        navigator.vibrate?.([200, 100, 200]);
        if (strum) strummed(); else enter();
        return;
      }
      const lead = elapsed < 0;
      root.dataset.phase = lead ? 'lead' : 'run';
      set(clock, String(Math.ceil(lead ? -elapsed : SECONDS - elapsed)));
      if (lead) {
        light(0);
        set(cue, `Start on ${a}`);
      } else if (bpm) {
        const now = position(elapsed, bpm, beatsPerChord);
        light(now.chord);
        slots.forEach((el, i) => el.classList.toggle('now', i === now.slot));
        set(cue, strum && now.beatsLeft === 1 ? `${pair[1 - now.chord]} next` : `Play ${pair[now.chord]}`);
      } else {
        light(null);
        set(cue, 'Strum once, switch');
      }
    };
    const timer = setInterval(tick, 30);
    cancel = () => { clearInterval(timer); sound.stop(); };
    show('lead', guide, cue, clock, h('button', { class: 'wide', onclick: () => { stopDrill(); ready(); } }, 'Stop'));
    tick();
  }

  function strummed() {
    const again = () => { stopDrill(); run(); };
    show('strummed',
      h('p', { class: 'cue', role: 'status' }, 'Time’s up'),
      h('p', { class: 'how' }, 'Did every switch land on the beat? Go faster. If not, go slower.'),
      h('button', { class: 'primary', onclick: again }, 'Go again'),
      tempoControl(progress.metronome, true),
      h('button', { class: 'wide', onclick: () => { stopDrill(); progress.drillMode = 'speed'; save(); ready(); } }, 'Try the speed test'));
  }

  function enter() {
    const input = h('input', {
      type: 'number', inputmode: 'numeric', min: 0, max: MAX_COUNT, step: 1, required: true, id: 'count', 'aria-describedby': 'count-help',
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
      h('label', { for: 'count' }, 'How many clean switches?'),
      h('p', { class: 'muted', id: 'count-help' }, `${a} to ${b} is 1, back to ${a} is 2. Lost count? Put your best guess.`,
        progress.metronome.on && ` The metronome clicked for ${clickTimes(progress.metronome.bpm, SECONDS).length - 1} switches, so take off the ones you missed.`),
      input,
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
