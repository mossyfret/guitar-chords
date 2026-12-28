export const FACES = [
  { face: '💀', label: 'Dead' },
  { face: '😭', label: 'Painful' },
  { face: '🤬', label: 'Argh' },
  { face: '😎', label: 'Cool' },
  { face: '🤩', label: 'Legend' },
];
export const TOP = FACES.length; // ratings run from 1 to 5
export const UNLOCK = 4; // 😎 on every change opens the next song
export const IN_A_ROW = 3; // this many 🤩 running completes a change
export const faceFor = (rating) => FACES[rating - 1];

// Ratings belong to the pair, whichever way round it is and whichever song it came from.
export const pairKey = (a, b) => [a, b].sort().join('|');
export const scoresFor = (progress, a, b) => progress.scores?.[pairKey(a, b)] ?? [];
export const bestOf = (scores) => (scores.length ? Math.max(...scores.map((s) => s.rating)) : null);

// How many top ratings in a row, ending with the latest.
export function streakOf(scores) {
  const fromEnd = scores.toReversed().findIndex((s) => s.rating !== TOP);
  return fromEnd === -1 ? scores.length : fromEnd;
}

// Once a change is complete it stays complete, even after a bad day.
export const isComplete = (scores) => scores.some((_, i) => streakOf(scores.slice(0, i + 1)) >= IN_A_ROW);

// F is hard early on, so every change with F can also be drilled with Fmaj7.
export const swap = (pair, from, to) => pair.map((c) => (c === from ? to : c));

// Fmaj7 counts towards unlocking, so F can't block the path. Completing still needs the real F.
const bestEitherWay = (progress, pair) => Math.max(
  bestOf(scoresFor(progress, ...pair)) ?? 0,
  bestOf(scoresFor(progress, ...swap(pair, 'F', 'Fmaj7'))) ?? 0,
);
export const isCleared = (progress, pair) => bestEitherWay(progress, pair) >= UNLOCK;

// The first version saved a count of changes per minute, where 60 was a pass.
export const ratingFromCount = (count) => Math.min(TOP, Math.floor(count / 15) + 1);

export function addScore(progress, a, b, rating, at = new Date().toISOString()) {
  progress.scores ??= {};
  (progress.scores[pairKey(a, b)] ??= []).push({ at, rating });
}

export function removeLastScore(progress, a, b) {
  const key = pairKey(a, b);
  progress.scores[key].pop();
  if (!progress.scores[key].length) delete progress.scores[key];
}

export const rankOf = (progress, pair) =>
  (isComplete(scoresFor(progress, ...pair)) ? TOP + 1 : bestEitherWay(progress, pair));

// The change most worth drilling: untested ones first in song order, then the lowest best, completed ones last.
export function weakestPair(progress, pairs) {
  const rank = (pair) => rankOf(progress, pair);
  return pairs.reduce((weak, pair) => (rank(pair) < rank(weak) ? pair : weak));
}
