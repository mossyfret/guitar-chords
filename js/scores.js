export const FACES = [
  { face: '💀', label: 'Dead' },
  { face: '😭', label: 'Painful' },
  { face: '🤬', label: 'Argh' },
  { face: '😎', label: 'Cool' },
  { face: '🤩', label: 'Legend' },
];
export const PASS = FACES.length; // ratings run from 1 to 5
export const faceFor = (rating) => FACES[rating - 1];

// Ratings belong to the pair, whichever way round it is and whichever song it came from.
export const pairKey = (a, b) => [a, b].sort().join('|');
export const scoresFor = (progress, a, b) => progress.scores?.[pairKey(a, b)] ?? [];
export const bestOf = (scores) => (scores.length ? Math.max(...scores.map((s) => s.rating)) : null);
export const isPassed = (scores) => bestOf(scores) === PASS;

// The first version saved a count of changes per minute, where 60 was a pass.
export const ratingFromCount = (count) => Math.min(PASS, Math.floor(count / 15) + 1);

export function addScore(progress, a, b, rating, at = new Date().toISOString()) {
  progress.scores ??= {};
  (progress.scores[pairKey(a, b)] ??= []).push({ at, rating });
}

export function removeLastScore(progress, a, b) {
  const key = pairKey(a, b);
  progress.scores[key].pop();
  if (!progress.scores[key].length) delete progress.scores[key];
}

// The change most worth drilling: untested ones first in song order, then the lowest best.
export function weakestPair(progress, pairs) {
  const rank = ([a, b]) => bestOf(scoresFor(progress, a, b)) ?? 0;
  return pairs.reduce((weak, pair) => (rank(pair) < rank(weak) ? pair : weak));
}
