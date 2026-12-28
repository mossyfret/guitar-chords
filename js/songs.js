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

// A song opens once every song before it is cleared.
export const isOpen = (progress, songs, song) =>
  isReady(song) && songs.every((s) => s.number >= song.number || songCleared(progress, s));

// The newest open song, or the first unfinished one when there is nothing left to unlock.
export function nextSong(progress, songs) {
  const open = songs.filter((s) => isOpen(progress, songs, s));
  return open.find((s) => !songCleared(progress, s)) ?? open.find((s) => !songComplete(progress, s));
}
