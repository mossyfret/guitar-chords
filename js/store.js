import { MAX_COUNT } from './scores.js';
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
    const ok = Array.isArray(list) && list.length > 0 && list.every((s) => Number.isInteger(s?.count)
      && s.count >= 0 && s.count <= MAX_COUNT && !Number.isNaN(Date.parse(s.at)));
    if (!ok) throw new Error(`Bad scores for ${pair}`);
  }
  if (data.drillMode !== undefined && !['strum', 'speed'].includes(data.drillMode)) throw new Error('Bad drill mode');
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

export const save = (progress) => localStorage.setItem(KEY, JSON.stringify(progress));
