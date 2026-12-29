export const MIN_BPM = 40;
export const MAX_BPM = 160;

// Seconds from the start of the drill at which the metronome clicks.
export function clickTimes(bpm, seconds) {
  const count = Math.ceil((seconds * bpm) / 60);
  return Array.from({ length: count }, (_, i) => (i * 60) / bpm);
}

// Which chord (0 or 1) and which strum slot of the bar we are on, and how many beats until the switch.
export function position(elapsed, bpm, beatsPerChord, slotsPerBeat = 2, slots = 8) {
  const beats = (elapsed * bpm) / 60 + 1e-6;
  const beat = Math.floor(beats);
  return {
    chord: Math.floor(beat / beatsPerChord) % 2,
    slot: Math.floor(beats * slotsPerBeat + 1e-6) % slots,
    beatsLeft: beatsPerChord - (beat % beatsPerChord),
  };
}

// Schedules every sound up front on the audio clock, so slow frames can't shift the beat.
// The first click on each new chord is higher, so you can hear the switch.
// `accents` lists the beats a chord starts on, when they aren't evenly spaced. `countIn` clicks lead up to the start.
export function playDrill({ leadIn, seconds, bpm, beatsPerChord, accents, countIn = 0 }) {
  const Audio = globalThis.AudioContext;
  if (!Audio) return { stop() {}, elapsed: () => null };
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
  if (bpm) {
    for (let i = 1; i <= countIn; i++) beep(start - (i * 60) / bpm, 880, 0.05, 0.4);
    const high = (i) => (accents ? accents.has(i) : beatsPerChord > 1 && i % beatsPerChord === 0);
    clickTimes(bpm, seconds).forEach((t, i) => {
      if (i) beep(start + t, high(i) ? 1320 : 880, 0.05, 0.4);
    });
  }
  [0, 0.3, 0.6].forEach((gap) => beep(start + seconds + gap, 660, 0.25, 0.6));
  return {
    stop() { if (ctx.state !== 'closed') ctx.close(); },
    // Seconds since the start as heard, or null if sound isn't running.
    elapsed: () => (ctx.state === 'running' ? ctx.currentTime - start - (ctx.outputLatency || 0) : null),
  };
}

// Reads the seconds since the start, below zero during the lead-in.
export function soundClock(sound, leadIn) {
  let startsAt = performance.now() + leadIn * 1000;
  let synced = false;
  return () => {
    const elapsed = (performance.now() - startsAt) / 1000;
    if (synced || elapsed <= -1) return elapsed;
    // Sound starts a little late on some phones. Shift the picture to match it.
    synced = true;
    const heard = sound.elapsed();
    if (heard === null || Math.abs(elapsed - heard) >= 1) return elapsed;
    startsAt += (elapsed - heard) * 1000;
    return heard;
  };
}
