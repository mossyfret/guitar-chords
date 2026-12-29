import { isCleared, isComplete, scoresFor } from './scores.js';

// Statuses set by hand in the first version. Still accepted in backups, no longer used.
export const STATUSES = { new: 'Not started', learning: 'Learning', done: 'Done' };

// Chords in this song that no earlier song has used.
export function newChords(songs, number) {
  const seen = new Set(songs.filter((s) => s.number < number).flatMap((s) => s.chords));
  return songs.find((s) => s.number === number).chords.filter((c) => !seen.has(c));
}

export const isReady = (song) => song.verified !== 'no';

export const songCleared = (progress, song) => isReady(song) && song.changes.every((p) => isCleared(progress, p));
export const songComplete = (progress, song) =>
  isReady(song) && song.changes.every((p) => isComplete(scoresFor(progress, ...p)));

// Songs marked `bonus` in songs.json are extras: they never hold up the path.
const onPath = (progress, songs, song) =>
  isReady(song) && !song.bonus && songs.every((s) => s.bonus || s.number >= song.number || songCleared(progress, s));

// Any song further on opens early once cleared path songs have used all its chords.
export function isEarly(progress, songs, song) {
  if (!isReady(song) || onPath(progress, songs, song)) return false;
  const met = new Set(songs.filter((s) => onPath(progress, songs, s) && songCleared(progress, s)).flatMap((s) => s.chords));
  return song.chords.every((c) => met.has(c));
}

// Songs that opened early because this song taught their last missing chord. Bonus songs first.
export function openedBy(progress, songs, song) {
  const fresh = newChords(songs, song.number);
  const opened = songs.filter((s) => s.chords.some((c) => fresh.includes(c)) && isEarly(progress, songs, s));
  return [...opened.filter((s) => s.bonus), ...opened.filter((s) => !s.bonus)];
}

export const isOpen = (progress, songs, song) => onPath(progress, songs, song) || isEarly(progress, songs, song);

// The path song that teaches the last chord this one needs.
export const taughtBy = (songs, song) =>
  songs.findLast((s) => !s.bonus && newChords(songs, s.number).some((c) => song.chords.includes(c)));

// The path in order, with each bonus straight after the song that opens it.
export const inOrder = (songs) => songs.filter((s) => !s.bonus)
  .flatMap((s) => [s, ...songs.filter((b) => b.bonus && taughtBy(songs, b) === s)]);

// The newest song on the path. When the path is cleared, any song not cleared yet, then any not complete.
export function nextSong(progress, songs) {
  const open = songs.filter((s) => isOpen(progress, songs, s));
  return open.find((s) => !s.bonus && !songCleared(progress, s) && onPath(progress, songs, s))
    ?? open.find((s) => !songCleared(progress, s)) ?? open.find((s) => !songComplete(progress, s));
}
