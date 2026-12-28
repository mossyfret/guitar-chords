// Keeps the screen on while wanted. The browser drops the lock whenever the page
// is hidden, so take it again when the page comes back.
let wanted = false;
let lock = null;
let pending = false;

async function sync() {
  if (pending || !navigator.wakeLock) return;
  pending = true;
  try {
    if (wanted && !lock && document.visibilityState === 'visible') {
      const taken = await navigator.wakeLock.request('screen');
      taken.addEventListener('release', () => { if (lock === taken) lock = null; });
      lock = taken;
    } else if (!wanted && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    return; // refused, for example by battery saver; tried again on the next visit
  } finally {
    pending = false;
  }
  if (!wanted && lock) sync(); // left the screen while the request was in flight
}

export function keepAwake(on) {
  wanted = on;
  sync();
}

document.addEventListener('visibilitychange', sync);
