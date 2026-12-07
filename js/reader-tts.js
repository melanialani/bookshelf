// Read aloud: speaks the book from the current page (or a selected sentence), one sentence
// at a time, highlights the sentence being read, and turns pages as it goes.
// Controls (pause, stop, speed, sleep timer) live in the reader's floating toolbar.

import { h, toast, setChildren } from './ui.js';
import { icon } from './icons.js';
import { state } from './state.js';
import { formatDecimal, formatNumber } from './format.js';
import {
  supportsSpeech, speak, stopSpeaking, speechOptions,
} from './tts.js';
import { sentenceRanges, firstSentenceAfter } from './book-text.js';
import {
  floatingBar, floatingIconButton, floatingMenuButton, setPlayState,
} from './reader-floating.js';

const HIGHLIGHT_NAME = 'wr-tts'; // styled by ::highlight(wr-tts) in the book CSS (reader-style.js)
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_MINUTES = [15, 30, 45, 60];
const MINUTE_MS = 60_000;

// The reading in progress. Replaced by a new object when reading jumps somewhere else,
// so an older loop notices (`run !== myRun`) and quits.
let run = null;

// ---------- Following the text ----------

const isPaginated = () => state.settings.reader.flow === 'paginated';

// The page on screen right now. Computed fresh: the reader's last "relocated" event can lag
// behind (epub.js reports it on the next animation frame).
// While scroll mode is moving, currentLocation() can be empty; then use the last reported page.
function currentPage(api) {
  const location = api.session.rendition.currentLocation();
  return location?.start ? location : api.session.lastLocation;
}

/** Range for a CFI, or null when that part of the book isn't loaded. */
function rangeOf(api, cfi) {
  try {
    return api.session.rendition.getRange(cfi) || null;
  } catch {
    return null;
  }
}

// Index of the chapter file a document shows. Scroll mode re-creates documents while
// scrolling, so the section index (not the document object) identifies "the same chapter".
function sectionOf(api, doc) {
  return api.session.rendition.getContents().find((contents) => contents.document === doc)?.sectionIndex ?? null;
}

// All sentences of the chapter file at the current page (or `from`), and where to start in them.
function sentencesFrom(api, from) {
  const start = from || rangeOf(api, currentPage(api)?.start?.cfi);
  if (!start) return null;
  const doc = start.startContainer.ownerDocument;
  const section = sectionOf(api, doc);
  const sentences = sentenceRanges(doc);
  let index = firstSentenceAfter(sentences, start.startContainer, start.startOffset);
  if (index < 0) index = sentences.length;
  // Never read a sentence twice (scroll mode can show the last one again after scrolling).
  const last = run?.lastSpoken;
  if (last && last.section === section) index = Math.max(index, last.index + 1);
  return {
    doc, section, sentences, index,
  };
}

// Scroll mode: if the chapter's document was re-created, find the sentences in the new one.
function refreshDocument(api, myRun) {
  if (myRun.doc?.defaultView) return;
  const contents = api.session.rendition.getContents().find((item) => item.sectionIndex === myRun.section);
  if (contents) {
    myRun.doc = contents.document;
    myRun.sentences = sentenceRanges(myRun.doc);
  } else {
    loadSentences(api, myRun);
  }
}

// True when the sentence starts after the last position on the current page.
function isBeyondPage(api, sentence) {
  const end = rangeOf(api, currentPage(api)?.end?.cfi);
  if (!end || end.startContainer.ownerDocument !== sentence.range.startContainer.ownerDocument) return false;
  return end.comparePoint(sentence.range.startContainer, sentence.range.startOffset) > 0;
}

function highlight(doc, range) {
  const view = doc.defaultView;
  if (!view?.CSS?.highlights || typeof view.Highlight !== 'function') return; // older browsers: no highlight
  if (range) view.CSS.highlights.set(HIGHLIGHT_NAME, new view.Highlight(range));
  else view.CSS.highlights.delete(HIGHLIGHT_NAME);
}

function showSentence(sentence) {
  if (isPaginated()) return;
  const element = sentence.range.startContainer.parentElement;
  element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ---------- Reading loop ----------

// Opens the start of the next chapter file. (In scroll mode "next page" would scroll one
// screen and could land in the middle of it.) Resolves false after the last chapter.
async function goToNextChapter(api, myRun) {
  if (myRun.section == null) return api.nextPage();
  const next = api.session.epub.spine.get(myRun.section + 1);
  if (!next) return false;
  await api.display(next.href);
  return true;
}

async function readLoop(api, myRun) {
  while (run === myRun && !myRun.isPaused) {
    if (myRun.sleepAt && Date.now() >= myRun.sleepAt) {
      finish(api, 'Sleep timer: stopped reading.');
      return;
    }
    refreshDocument(api, myRun);
    const sentence = myRun.sentences[myRun.index];
    // The next sentence is on the next page (page mode), or this chapter is done: move on.
    if (!sentence || (isPaginated() && isBeyondPage(api, sentence))) {
      myRun.isTurning = true;
      const moved = await (sentence ? api.nextPage() : goToNextChapter(api, myRun)); // eslint-disable-line no-await-in-loop
      myRun.isTurning = false;
      if (run !== myRun) return;
      if (!moved) {
        finish(api, 'Finished reading the book.');
        return;
      }
      if (!sentence) loadSentences(api, myRun);
      continue; // eslint-disable-line no-continue
    }
    showSentence(sentence);
    highlight(myRun.doc, sentence.range);
    const finished = await speak(sentence.text, speechOptions(state.settings.reader)); // eslint-disable-line no-await-in-loop
    if (run !== myRun || myRun.isPaused) return;
    if (!finished) {
      finish(api, 'Reading stopped: the voice is not available. Try another voice in Display settings › Controls.');
      return;
    }
    myRun.lastSpoken = { section: myRun.section, index: myRun.index };
    myRun.index += 1;
    updateToolbar();
  }
}

function loadSentences(api, myRun, from = null) {
  const found = sentencesFrom(api, from);
  myRun.doc = found?.doc || null;
  myRun.section = found?.section ?? null;
  myRun.sentences = found?.sentences || [];
  myRun.index = found?.index || 0;
}

// Starts a fresh loop from the current page, e.g. after the reader jumped somewhere else.
function restartFromPage(api) {
  if (!run) return;
  stopSpeaking();
  highlight(run.doc, null);
  run = { ...run, lastSpoken: null };
  loadSentences(api, run);
  if (!run.isPaused) readLoop(api, run);
}

// A page change that Read aloud didn't make (tap, slider, contents): follow it.
function handleRelocated(api) {
  if (!run || run.isTurning || !isPaginated()) return;
  const sentence = run.sentences[run.index];
  const start = rangeOf(api, currentPage(api)?.start?.cfi);
  const isStillOnPage = sentence && start && start.startContainer.ownerDocument === run.doc
    && !isBeyondPage(api, sentence)
    && start.comparePoint(sentence.range.endContainer, sentence.range.endOffset) >= 0;
  if (!isStillOnPage) restartFromPage(api);
}

// ---------- Toolbar ----------

let toolbar = null;

function updateToolbar() {
  if (!toolbar || !run) return;
  const { playButton, speedButton, timerButton } = toolbar;
  setPlayState(playButton, run.isPaused, { continueLabel: 'Continue reading' });
  speedButton.textContent = `${formatDecimal(state.settings.reader.speechRate)}×`;
  const minutesLeft = run.sleepAt ? Math.max(1, Math.ceil((run.sleepAt - Date.now()) / MINUTE_MS)) : null;
  setChildren(timerButton, icon('timer', 18), minutesLeft ? h('span', { class: 'num' }, `${formatNumber(minutesLeft)} min`) : null);
  timerButton.classList.toggle('active', Boolean(minutesLeft));
}

const speedItems = (api) => SPEEDS.map((speed) => ({
  label: `${formatDecimal(speed)}×${speed === 1 ? ' (normal)' : ''}`,
  icon: speed === state.settings.reader.speechRate ? 'check' : null,
  onClick: async () => {
    await api.updateSettings({ speechRate: speed });
    updateToolbar();
  },
}));

const sleepItems = () => [
  ...SLEEP_MINUTES.map((minutes) => ({ label: `Stop after ${formatNumber(minutes)} minutes`, onClick: () => setSleepTimer(minutes) })),
  run?.sleepAt ? { label: 'Turn off sleep timer', icon: 'x', onClick: () => setSleepTimer(null) } : null,
];

function buildToolbar(api) {
  toolbar = {
    playButton: floatingIconButton('pause', 'Pause', () => togglePause(api)),
    speedButton: floatingMenuButton('Reading speed', () => speedItems(api), 'num'),
    timerButton: floatingMenuButton('Sleep timer', sleepItems),
    mode: null,
  };
  const stopButton = floatingIconButton('stop', 'Stop reading', () => api.endMode(toolbar.mode));
  return floatingBar('Read aloud', 'volume', toolbar.playButton, toolbar.speedButton, toolbar.timerButton, stopButton);
}

function setSleepTimer(minutes) {
  if (!run) return;
  run.sleepAt = minutes ? Date.now() + minutes * MINUTE_MS : null;
  updateToolbar();
  toast(minutes ? `Reading stops in ${formatNumber(minutes)} minutes.` : 'Sleep timer off.');
}

function togglePause(api) {
  if (!run) return;
  run.isPaused = !run.isPaused;
  if (run.isPaused) {
    stopSpeaking(); // the current sentence starts again on continue
  } else {
    readLoop(api, run);
  }
  updateToolbar();
}

// ---------- Start / stop ----------

// Called by the reader when the mode ends (Stop button, closing the book, layout change).
function cleanUp(api) {
  const ending = run;
  run = null;
  stopSpeaking();
  if (ending?.doc) highlight(ending.doc, null);
  clearInterval(ending?.clockTimer);
  if (ending?.onRelocated) api.session?.rendition?.off('relocated', ending.onRelocated); // epub.js throws on off(undefined)
  toolbar = null;
}

function finish(api, message) {
  if (toolbar?.mode) api.endMode(toolbar.mode);
  if (message) toast(message);
}

/**
 * Starts reading aloud from the current page, or from the sentence at `from` (a DOM range
 * inside the book, e.g. the selected text).
 */
export function startReadAloud(api, { from = null } = {}) {
  if (!supportsSpeech || !api.session) return;
  const bar = buildToolbar(api);
  const mode = { name: 'readAloud', toolbar: bar, stop: () => cleanUp(api) };
  api.startMode(mode); // stops auto page turn or an earlier reading
  toolbar.mode = mode;

  run = {
    doc: null, sentences: [], index: 0, isPaused: false, isTurning: false, lastSpoken: null, sleepAt: null,
  };
  run.onRelocated = () => handleRelocated(api);
  run.clockTimer = setInterval(updateToolbar, 30_000); // keeps the sleep timer label current
  api.session.rendition.on('relocated', run.onRelocated);
  loadSentences(api, run, from);
  updateToolbar();
  readLoop(api, run);
}
