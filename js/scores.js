export const PASS = 60;
export const MAX_COUNT = 200;

// Scores belong to the pair, whichever way round it is and whichever song it came from.
export const pairKey = (a, b) => [a, b].sort().join('|');
export const scoresFor = (progress, a, b) => progress.scores?.[pairKey(a, b)] ?? [];
export const bestOf = (scores) => (scores.length ? Math.max(...scores.map((s) => s.count)) : null);
export const isPassed = (scores) => bestOf(scores) >= PASS;

export function addScore(progress, a, b, count, at = new Date().toISOString()) {
  progress.scores ??= {};
  (progress.scores[pairKey(a, b)] ??= []).push({ at, count });
}

export function removeLastScore(progress, a, b) {
  const key = pairKey(a, b);
  progress.scores[key].pop();
  if (!progress.scores[key].length) delete progress.scores[key];
}

// The change most worth drilling: untested ones first in song order, then the lowest best.
export function slowestPair(progress, pairs) {
  const rank = ([a, b]) => bestOf(scoresFor(progress, a, b)) ?? -1;
  return pairs.reduce((slow, pair) => (rank(pair) < rank(slow) ? pair : slow));
}
