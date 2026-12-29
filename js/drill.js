import { label as short } from './chords.js';
import { h } from './dom.js';
import { FACES, IN_A_ROW, TOP, addScore, bestOf, faceFor, isComplete, removeLastScore, scoresFor, streakOf, swap } from './scores.js';
import { MAX_BPM, MIN_BPM, playDrill, position } from './sound.js';
import { slotsPerBeat, strumGuide } from './strum.js';

const LEAD_IN = 5;
const SECONDS = 60;

let cancel = () => {};
export const stopDrill = () => { cancel(); cancel = () => {}; };

export const drillLink = (song, [a, b]) =>
  `#/song/${song.number}/drill/${encodeURIComponent(a)}/${encodeURIComponent(b)}`;

export function drillPairs(song) {
  return song.changes.flatMap((p) => (p.includes('F') ? [p, swap(p, 'F', 'Fmaj7')] : [p]));
}

const SHOWN = 3; // newly opened songs named on the result, so the buttons stay in reach

export function drillScreen({ song, pair, progress, save, chordBox, unlocked, bonus, completed, extras, back, following }) {
  const [a, b] = pair;
  const [A, B] = pair.map(short);
  const panel = h('section', { class: 'drill-panel' });
  const boxes = pair.map((name) => chordBox(name));
  const root = h('div', { class: 'drill' },
    h('header', {},
      h('a', { class: 'back', href: back.href }, `‹ ${back.text}`),
      h('h1', {}, `${A} ↔ ${B}`),
      extras),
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
        ? `Play the whole pattern on ${A}, then the whole pattern on ${B}, and keep swapping. The lit box shows which chord to play.`
        : `Strum ${A} once, switch, strum ${B} once, switch back. Go as fast as you can without buzzing.`),
      h('button', { class: 'primary start', onclick: run }, `Start ${SECONDS} seconds`),
      h('p', { class: 'muted' }, `You get ${LEAD_IN} seconds to pick up your guitar.`),
      tempoControl(metronome, strum),
      hardChordOffer(), history());
  }

  function modePicker() {
    return h('fieldset', { class: 'picker modes' }, h('legend', { class: 'sr-only' }, 'Drill type'),
      [['strum', 'Strum along'], ['speed', 'Quick switches']].map(([value, text]) => h('label', {},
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
    const setTo = (bpm) => {
      metronome.bpm = Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
      readout.textContent = `${metronome.bpm} bpm`;
      save();
    };
    const step = (by) => () => setTo(metronome.bpm + by);
    const tempo = h('div', { class: 'tempo', hidden: !strum && !metronome.on },
      h('button', { onclick: step(-5) }, 'Slower'), readout, h('button', { onclick: step(5) }, 'Faster'),
      strum && h('button', { class: 'song-speed', onclick: () => setTo(song.bpm) }, `Use song tempo: ${song.bpm} bpm`));
    if (strum) return tempo; // strumming in time always needs the beat
    const toggle = h('input', {
      type: 'checkbox', checked: metronome.on,
      onchange: () => { metronome.on = toggle.checked; tempo.hidden = !metronome.on; save(); },
    });
    return [h('label', { class: 'switch' }, toggle, 'Metronome: switch on every click'), tempo];
  }

  function hardChordOffer() {
    const [from, to, text] = pair.includes('F') ? ['F', 'Fmaj7', 'F too hard? Drill it with Fmaj7']
      : pair.includes('Fmaj7') && !song.chords.includes('Fmaj7') ? ['Fmaj7', 'F', 'Ready for the full F?'] : [];
    return from && h('a', { class: 'link-button', href: drillLink(song, swap(pair, from, to)) }, text);
  }

  function history() {
    const all = scores();
    if (!all.length) return null;
    const recent = all.slice(-7);
    const best = faceFor(bestOf(all));
    return h('div', { class: 'history' },
      h('p', { class: 'best' }, `Best ${best.face} ${best.label}`, isComplete(all) && h('span', { class: 'passed' }, '✓ Complete')),
      all.length > 1 && h('p', { class: 'recent' }, h('span', { class: 'muted' }, 'Lately, newest last'),
        h('span', { class: 'faces', role: 'img', 'aria-label': recent.map((s) => faceFor(s.rating).label).join(', ') },
          recent.map((s) => faceFor(s.rating).face).join(' '))));
  }

  function run() {
    const strum = progress.drillMode === 'strum';
    const bpm = strum || progress.metronome.on ? progress.metronome.bpm : null;
    const perBeat = slotsPerBeat(song.strum);
    const beatsPerChord = strum ? song.strum.length / perBeat : 1;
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
        rate();
        return;
      }
      const lead = elapsed < 0;
      root.dataset.phase = lead ? 'lead' : 'run';
      set(clock, String(Math.ceil(lead ? -elapsed : SECONDS - elapsed)));
      if (lead) {
        light(0);
        set(cue, `Start on ${A}`);
      } else if (bpm) {
        const now = position(elapsed, bpm, beatsPerChord, perBeat, song.strum.length);
        light(now.chord);
        slots.forEach((el, i) => el.classList.toggle('now', i === now.slot));
        set(cue, strum && now.beatsLeft === 1 ? `${[B, A][now.chord]} next` : `Play ${[A, B][now.chord]}`);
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

  function rate() {
    show('rate',
      h('p', { class: 'cue', role: 'status' }, 'How did the switches feel?'),
      h('div', { class: 'rating' }, FACES.map(({ face, label }, i) => h('button', {
        onclick: () => { addScore(progress, a, b, i + 1); save(); result(); },
      }, h('span', { class: 'face', 'aria-hidden': 'true' }, face), label))),
      h('button', { class: 'wide', onclick: () => { stopDrill(); ready(); } }, 'Skip'));
  }

  function result() {
    const all = scores();
    const { rating } = all.at(-1);
    const { face, label } = faceFor(rating);
    const opened = unlocked();
    const extra = bonus();
    const next = following();
    const streak = streakOf(all);
    const news = completed() ? `${song.title} is complete!`
      : isComplete(all) ? 'This change is complete.'
        : rating === TOP ? `${streak} in a row. ${IN_A_ROW - streak} more to complete this change.` : null;
    show('result',
      h('p', { class: 'big-face', role: 'status' }, face, h('span', {}, label)),
      news && h('p', { class: 'how news' }, news),
      opened && h('a', { class: 'link-button unlocked', href: `#/song/${opened.number}` }, `🔓 Unlocked: ${opened.title}`),
      opened && extra.slice(0, SHOWN).map((s) => h('a', { class: 'link-button bonus-open', href: `#/song/${s.number}` }, `${s.bonus ? '🎁 Bonus' : 'Open early'}: ${s.title}`)),
      opened && extra.length > SHOWN && h('a', { class: 'link-button bonus-open', href: '#/' }, `And ${extra.length - SHOWN} more on the path`),
      next?.main && h('a', { class: 'primary', href: next.href }, next.text),
      h('button', { class: next?.main ? 'wide' : 'primary', onclick: () => { stopDrill(); run(); } }, 'Go again'),
      tempoControl(progress.metronome, progress.drillMode === 'strum'),
      next && !next.main && h('a', { class: 'link-button', href: next.href }, next.text),
      history(),
      h('button', {
        class: 'wide',
        onclick: () => { removeLastScore(progress, a, b); save(); rate(); },
      }, 'Tapped the wrong face? Change it'));
  }

  ready();
  return root;
}
