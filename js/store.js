import { TOP, ratingFromCount } from './scores.js';
import { STATUSES } from './songs.js';
import { MAX_BPM, MIN_BPM } from './sound.js';

const KEY = 'guitar-practice';
const empty = () => ({ app: KEY, version: 1, songs: {}, scores: {} });

// Throws if the data isn't a progress file from this app.
export function parseProgress(text) {
  const data = JSON.parse(text);
  if (data?.app !== KEY || data.version !== 1 || typeof data.songs !== 'object' || !data.songs) {
    throw new Error('Not a progress file from this app');
  }
  for (const [n, s] of Object.entries(data.songs)) {
    if (!/^\d+$/.test(n) || !Object.hasOwn(STATUSES, s)) throw new Error(`Bad entry for song ${n}`);
  }
  // Backups made before drills existed have no scores or metronome setting.
  data.scores ??= {};
  if (typeof data.scores !== 'object') throw new Error('Bad scores');
  for (const [pair, list] of Object.entries(data.scores)) {
    const bad = new Error(`Bad scores for ${pair}`);
    if (!Array.isArray(list) || !list.length) throw bad;
    data.scores[pair] = list.map((s) => {
      const rating = Number.isInteger(s?.count) && s.count >= 0 ? ratingFromCount(s.count) : s?.rating;
      if (!Number.isInteger(rating) || rating < 1 || rating > TOP || Number.isNaN(Date.parse(s.at))) throw bad;
      return { at: s.at, rating };
    });
  }
  if (data.drillMode !== undefined && !['strum', 'speed'].includes(data.drillMode)) throw new Error('Bad drill mode');
  if (data.exportedAt !== undefined && Number.isNaN(Date.parse(data.exportedAt))) throw new Error('Bad backup date');
  const slow = data.together;
  if (slow !== undefined && !(slow && typeof slow === 'object' && Object.values(slow).every((b) => b >= MIN_BPM && b <= MAX_BPM))) {
    throw new Error('Bad play-along speed');
  }
  const m = data.metronome;
  if (m && !(typeof m.on === 'boolean' && m.bpm >= MIN_BPM && m.bpm <= MAX_BPM)) throw new Error('Bad metronome setting');
  return data;
}

export function load() {
  const text = localStorage.getItem(KEY);
  if (!text) return empty();
  try {
    return parseProgress(text);
  } catch {
    localStorage.setItem(`${KEY}-unreadable`, text); // keep it rather than overwrite it
    return empty();
  }
}

// Ratings that exist only on this phone.
export const unsaved = (progress) => Object.values(progress.scores ?? {}).flat()
  .filter((s) => !progress.exportedAt || Date.parse(s.at) > Date.parse(progress.exportedAt)).length;

export const save = (progress) => localStorage.setItem(KEY, JSON.stringify(progress));
