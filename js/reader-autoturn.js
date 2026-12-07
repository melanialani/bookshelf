// Auto page turn: turns the page every few seconds (page mode) or scrolls slowly (scroll mode).
// Controls (pause, speed, stop) live in the reader's floating toolbar.

import { toast } from './ui.js';
import {
  floatingBar, floatingIconButton, floatingMenuButton, setPlayState,
} from './reader-floating.js';
import { state } from './state.js';
import { formatNumber } from './format.js';

const PAGE_SECONDS = [10, 15, 20, 30, 45, 60, 90];
const SCROLL_SPEEDS = [10, 20, 30, 45, 60, 90]; // pixels per second
const TICK_MS = 250;
const END_WAIT_MS = 3000; // scroll mode: no movement this long = end of the book

let current = null; // the running auto turn

const isPaginated = () => state.settings.reader.flow === 'paginated';
const settings = () => state.settings.reader;

// ---------- Page mode ----------

function scheduleNextTurn() {
  current.nextTurnAt = Date.now() + settings().autoTurnSeconds * 1000;
}

async function tickPages(api, myRun) {
  if (current !== myRun || myRun.isPaused || myRun.isTurning || Date.now() < myRun.nextTurnAt) return;
  myRun.isTurning = true;
  const moved = await api.nextPage();
  myRun.isTurning = false;
  if (current !== myRun) return;
  if (!moved) finish(api, 'Auto page turn stopped: end of the book.');
  else scheduleNextTurn();
}

// ---------- Scroll mode ----------

function scrollStep(api, myRun, time) {
  if (current !== myRun) return;
  const container = api.session?.rendition?.manager?.container;
  if (!container) return;
  if (!myRun.isPaused && myRun.lastTime != null) {
    const seconds = Math.min(0.1, (time - myRun.lastTime) / 1000); // cap: a background tab must not jump far
    // Keep the exact (fractional) position ourselves; scrollTop rounds it.
    // A different scrollTop means the reader scrolled by hand: continue from there.
    if (myRun.position == null || Math.abs(container.scrollTop - myRun.position) > 2) myRun.position = container.scrollTop;
    myRun.position += settings().autoScrollSpeed * seconds;
    const before = container.scrollTop;
    container.scrollTop = myRun.position;
    if (container.scrollTop !== before) myRun.lastMovedAt = time;
    else if (time - myRun.lastMovedAt > END_WAIT_MS) {
      finish(api, 'Auto scroll stopped: end of the book.');
      return;
    }
  }
  myRun.lastTime = time;
  myRun.lastMovedAt ??= time; // counts as "moved" when scrolling starts or continues
  myRun.frame = requestAnimationFrame((next) => scrollStep(api, myRun, next));
}

// ---------- Toolbar ----------

const speedLabel = () => (isPaginated()
  ? `${formatNumber(settings().autoTurnSeconds)} s`
  : `${formatNumber(settings().autoScrollSpeed)} px/s`);

function updateToolbar() {
  if (!current) return;
  setPlayState(current.playButton, current.isPaused);
  current.speedButton.textContent = speedLabel();
}

function speedMenuItems(api) {
  const [key, values, label] = isPaginated()
    ? ['autoTurnSeconds', PAGE_SECONDS, (value) => `Every ${formatNumber(value)} seconds`]
    : ['autoScrollSpeed', SCROLL_SPEEDS, (value) => `${formatNumber(value)} pixels per second`];
  return values.map((value) => ({
    label: label(value),
    icon: value === settings()[key] ? 'check' : null,
    onClick: async () => {
      await api.updateSettings({ [key]: value });
      if (current && isPaginated()) scheduleNextTurn();
      updateToolbar();
    },
  }));
}

function togglePause() {
  if (!current) return;
  current.isPaused = !current.isPaused;
  current.lastMovedAt = null; // a pause doesn't count toward "reached the end"
  if (!current.isPaused && isPaginated()) scheduleNextTurn(); // a full interval after continuing
  updateToolbar();
}

// ---------- Start / stop ----------

function cleanUp(api) {
  const ending = current;
  current = null;
  clearInterval(ending?.timer);
  cancelAnimationFrame(ending?.frame);
  if (ending?.onRelocated) api.session?.rendition?.off('relocated', ending.onRelocated); // epub.js throws on off(undefined)
}

function finish(api, message) {
  if (current) api.endMode(current.mode);
  toast(message);
}

export function startAutoTurn(api) {
  if (!api.session) return;
  const playButton = floatingIconButton('pause', 'Pause', togglePause);
  const speedButton = floatingMenuButton('Speed', () => speedMenuItems(api), 'num');
  const stopButton = floatingIconButton('stop', 'Stop auto page turn', () => api.endMode(current?.mode));
  const toolbar = floatingBar(isPaginated() ? 'Auto turn' : 'Auto scroll', 'autoTurn', playButton, speedButton, stopButton);

  const mode = { name: 'autoTurn', toolbar, stop: () => cleanUp(api) };
  api.startMode(mode); // stops Read aloud or an earlier auto turn
  current = {
    mode, playButton, speedButton, isPaused: false, isTurning: false,
  };
  const myRun = current;
  if (isPaginated()) {
    scheduleNextTurn();
    // Turning a page by hand restarts the countdown.
    myRun.onRelocated = () => { if (current === myRun && !myRun.isTurning) scheduleNextTurn(); };
    api.session.rendition.on('relocated', myRun.onRelocated);
    myRun.timer = setInterval(() => tickPages(api, myRun), TICK_MS);
  } else {
    myRun.frame = requestAnimationFrame((time) => scrollStep(api, myRun, time));
  }
  updateToolbar();
}
