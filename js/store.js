import { STATUSES } from './songs.js';

const KEY = 'guitar-practice';
const empty = () => ({ app: KEY, version: 1, songs: {} });

// Throws if the data isn't a progress file from this app.
export function parseProgress(text) {
  const data = JSON.parse(text);
  if (data?.app !== KEY || data.version !== 1 || typeof data.songs !== 'object' || !data.songs) {
    throw new Error('Not a progress file from this app');
  }
  for (const [n, s] of Object.entries(data.songs)) {
    if (!/^\d+$/.test(n) || !Object.hasOwn(STATUSES, s)) throw new Error(`Bad entry for song ${n}`);
  }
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

export const save = (progress) => localStorage.setItem(KEY, JSON.stringify(progress));
