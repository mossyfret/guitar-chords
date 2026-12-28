import { h } from './dom.js';

const COUNTS = ['1', '&', '2', '&', '3', '&', '4', '&'];

// Six-letter patterns are 6/8: two beats of three strums. The rest are 4/4 in half beats.
export const isSixEight = (pattern) => pattern.length === 6;
export const slotsPerBeat = (pattern) => (isSixEight(pattern) ? 3 : 2);
const NAMES = { D: 'Down', U: 'Up' };

export function strumWords(pattern) {
  const strokes = [...pattern].filter((s) => s !== '-').map((s) => NAMES[s]);
  return new Set(strokes).size === 1 ? `${strokes[0]} ×${strokes.length}` : strokes.join(', ').replace(/, (\w)/g, (_, c) => `, ${c.toLowerCase()}`);
}

export const noteValue = (pattern) => (isSixEight(pattern)
  ? 'eighth notes, or quavers (three strums on each beat). Accent 1 and 4: play them louder'
  : [...pattern].some((s, i) => i % 2 && s !== '-')
  ? 'eighth notes, or quavers (your hand moves twice on each beat)'
  : 'quarter notes, or crotchets (one strum on each beat)');

export const timeSignature = (pattern) => (isSixEight(pattern)
  ? '6/8 (six eighth notes to a bar, felt as two beats)'
  : '4/4 (four beats to a bar)');

export const tempoLine = (song) => h('p', {}, h('strong', {}, 'Tempo: '), `about ${song.bpm} bpm (beats per minute)`);

export function strumGuide(pattern) {
  return h('div', { class: 'strum-guide' },
    h('p', { class: 'strum-words' }, strumWords(pattern)),
    h('div', { class: 'strum-value' },
      h('p', {}, h('strong', {}, 'Time signature: '), timeSignature(pattern)),
      h('p', {}, h('strong', {}, 'Rhythm: '), noteValue(pattern))),
    h('div', { class: `strum${isSixEight(pattern) ? ' six' : ''}`, 'aria-hidden': 'true' }, [...pattern].map((s, i) =>
      h('div', { class: i % slotsPerBeat(pattern) ? 'off' : 'beat' },
        h('span', { class: 'stroke' }, { D: '↓', U: '↑', '-': '' }[s]),
        h('span', { class: 'count' }, isSixEight(pattern) ? String(i + 1) : COUNTS[i])))));
}
