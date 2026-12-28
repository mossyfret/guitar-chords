export const MIN_BPM = 40;
export const MAX_BPM = 120;

// Seconds from the start of the drill at which the metronome clicks.
export function clickTimes(bpm, seconds) {
  const count = Math.ceil((seconds * bpm) / 60);
  return Array.from({ length: count }, (_, i) => (i * 60) / bpm);
}

// Schedules every sound up front on the audio clock, so slow frames can't shift the beat.
// Returns a function that silences whatever is left.
export function playDrill({ leadIn, seconds, bpm }) {
  const Audio = globalThis.AudioContext;
  if (!Audio) return () => {};
  const ctx = new Audio();
  ctx.resume();
  const start = ctx.currentTime + leadIn;
  const beep = (at, hz, length, volume) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length);
  };
  beep(start, 1320, 0.25, 0.5);
  if (bpm) clickTimes(bpm, seconds).slice(1).forEach((t) => beep(start + t, 880, 0.05, 0.4));
  [0, 0.3, 0.6].forEach((gap) => beep(start + seconds + gap, 660, 0.25, 0.6));
  return () => { if (ctx.state !== 'closed') ctx.close(); };
}
