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

// The path reaches a song once every song before it is cleared.
const onPath = (progress, songs, song) =>
  isReady(song) && songs.every((s) => s.number >= song.number || songCleared(progress, s));

// A later song opens early, as a bonus, once cleared songs on the path have used all its chords.
export function isBonus(progress, songs, song) {
  if (!isReady(song) || onPath(progress, songs, song)) return false;
  const met = new Set(songs.filter((s) => onPath(progress, songs, s) && songCleared(progress, s)).flatMap((s) => s.chords));
  return song.chords.every((c) => met.has(c));
}

// Bonus songs that opened because this song taught their last missing chord.
export function bonusFrom(progress, songs, song) {
  const fresh = newChords(songs, song.number);
  return songs.filter((s) => s.chords.some((c) => fresh.includes(c)) && isBonus(progress, songs, s));
}

export const isOpen = (progress, songs, song) => onPath(progress, songs, song) || isBonus(progress, songs, song);

// The newest song on the path, or the first unfinished one when there is nothing left to unlock. Never a bonus.
export function nextSong(progress, songs) {
  const open = songs.filter((s) => onPath(progress, songs, s));
  return open.find((s) => !songCleared(progress, s)) ?? open.find((s) => !songComplete(progress, s));
}
