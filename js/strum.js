import { h } from './dom.js';

const COUNTS = ['1', '&', '2', '&', '3', '&', '4', '&'];
const NAMES = { D: 'Down', U: 'Up' };

export function strumWords(pattern) {
  const strokes = [...pattern].filter((s) => s !== '-').map((s) => NAMES[s]);
  return new Set(strokes).size === 1 ? `${strokes[0]} ×${strokes.length}` : strokes.join(', ').replace(/, (\w)/g, (_, c) => `, ${c.toLowerCase()}`);
}

export const noteValue = (pattern) => ([...pattern].some((s, i) => i % 2 && s !== '-')
  ? 'Eighth notes (quavers): your hand moves twice per beat'
  : 'Quarter notes (crotchets): one strum per beat');

export function strumGuide(pattern) {
  return h('div', { class: 'strum-guide' },
    h('p', { class: 'strum-words' }, strumWords(pattern)),
    h('p', { class: 'muted strum-value' }, noteValue(pattern)),
    h('div', { class: 'strum', 'aria-hidden': 'true' }, [...pattern].map((s, i) =>
      h('div', { class: i % 2 ? 'off' : 'beat' },
        h('span', { class: 'stroke' }, { D: '↓', U: '↑', '-': '' }[s]),
        h('span', { class: 'count' }, COUNTS[i])))));
}
