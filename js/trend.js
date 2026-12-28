import { PASS } from './scores.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
};

// Line of the most recent scores against the pass mark.
export function trendChart(scores, limit = 12) {
  const recent = scores.slice(-limit);
  const W = 360, H = 150, left = 12, right = 44, top = 18, bottom = 12;
  const max = Math.max(PASS, ...recent.map((r) => r.count)) * 1.1;
  const x = (i) => left + (i * (W - left - right)) / Math.max(1, recent.length - 1);
  const y = (v) => H - bottom - (v / max) * (H - top - bottom);
  const last = recent.at(-1);
  const svg = s('svg', {
    viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'img',
    'aria-label': `Last ${recent.length} scores: ${recent.map((r) => r.count).join(', ')}. Pass mark ${PASS}.`,
  });
  svg.append(
    s('line', { x1: left, x2: W - right, y1: H - bottom, y2: H - bottom, class: 'axis' }),
    s('line', { x1: left, x2: W - right, y1: y(PASS), y2: y(PASS), class: 'pass-line' }),
    s('text', { x: left, y: y(PASS) - 6, class: 'pass-label' }, `Pass ${PASS}`),
    s('polyline', { points: recent.map((r, i) => `${x(i)},${y(r.count)}`).join(' '), class: 'trend-line' }),
    ...recent.map((r, i) => {
      const dot = s('circle', { cx: x(i), cy: y(r.count), r: 5, class: 'trend-dot' });
      dot.append(s('title', {}, `${r.count} on ${new Date(r.at).toLocaleDateString()}`));
      return dot;
    }),
    s('text', { x: x(recent.length - 1) + 10, y: y(last.count) + 6, class: 'trend-value' }, String(last.count)),
  );
  return svg;
}
