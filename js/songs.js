export const STATUSES = { new: 'Not started', learning: 'Learning', done: 'Done' };

// Chords in this song that no earlier song has used.
export function newChords(songs, number) {
  const seen = new Set(songs.filter((s) => s.number < number).flatMap((s) => s.chords));
  return songs.find((s) => s.number === number).chords.filter((c) => !seen.has(c));
}

export function nextSong(songs, statusOf) {
  return songs.find((s) => statusOf(s.number) !== 'done');
}

export const isReady = (song) => song.verified !== 'no';
