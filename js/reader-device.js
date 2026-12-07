// Device helpers for the reader: keep screen on, fullscreen, clock.

let wakeLock = null;
let wantAwake = false;

async function acquireWakeLock() {
  if (!wantAwake || wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch {
    wakeLock = null;
  }
}

export const supportsWakeLock = () => Boolean(navigator.wakeLock);

export async function setKeepAwake(enabled) {
  wantAwake = enabled;
  if (enabled) await acquireWakeLock();
  else {
    await wakeLock?.release();
    wakeLock = null;
  }
}

// The browser releases the lock when the page is hidden; take it again when visible.
document.addEventListener('visibilitychange', acquireWakeLock);

export const supportsFullscreen = () => Boolean(document.documentElement.requestFullscreen);
export const isFullscreen = () => Boolean(document.fullscreenElement);

export async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}

const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export function startClock(node) {
  const tick = () => { node.textContent = clockFormat.format(new Date()); };
  tick();
  const timer = setInterval(tick, 20_000);
  return () => clearInterval(timer);
}
