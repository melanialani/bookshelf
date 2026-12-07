// Reader core: opens a book with epub.js, owns the rendition, navigation,
// progress, panels and top bar. Feature modules (display settings, annotations,
// search, text replacement) plug in through the `api` object.

import * as db from './db.js';
import { state, finishedAtFor } from './state.js';
import {
  h, toast, openMenu, tabs, setChildren,
} from './ui.js';
import { icon } from './icons.js';
import { formatPercent } from './format.js';
import {
  buildBookCss, readerSurface, customFontAssetId, isDarkColor, RENDITION_KEYS,
} from './reader-style.js';
import { getAssetUrl } from './assets.js';
import { compileRules, applyRulesToDocument } from './replace-rules.js';
import * as readerAnnotations from './reader-annotations.js';
import { renderSearchPanel, resetSearch } from './reader-search.js';
import { renderDisplaySettings } from './reader-settings.js';
import { openReplaceRules } from './replace-panel.js';
import {
  setKeepAwake, toggleFullscreen, supportsFullscreen, startClock,
} from './reader-device.js';
import { supportsSpeech } from './tts.js';
import { startReadAloud } from './reader-tts.js';
import { startAutoTurn } from './reader-autoturn.js';
import { startReadingTracker, stopReadingTracker, noteReadingActivity } from './reading-stats.js';
import { tapZonesOf, zoneAt } from './reader-tap-zones.js';
import { playPageTurn } from './reader-page-turn.js';

const LOCATION_CHARS = 1600;
const SAVE_DELAY_MS = 800;
const STYLE_ID = 'web-reader-style';
// Settings that only repaint (no re-pagination needed).
const REPAINT_ONLY_KEYS = new Set([
  'themeId', 'textColor', 'backgroundColor', 'linkColor', 'usePublisherColors', 'backgroundImageId',
  'backgroundImageMode', 'dim', 'showStatusBar', 'tapMode', 'tapZones', 'pageAnimation', 'keepAwake',
  'speechVoice', 'speechRate', 'speechPitch', 'autoTurnSeconds', 'autoScrollSpeed',
]);
const PAGE_TURN_TIMEOUT_MS = 2500;
const PAGE_TURN_POLL_MS = 50;

let els = null;
let session = null; // { record, epub, rendition, flatToc, locationsReady, lastLocation, css, compiledRules, ... }
let stopClock = null;
// Read aloud or auto page turn: { name, toolbar, stop }. Only one runs at a time.
let activeMode = null;

// epub.js can land one spread early when it jumps into a section that is not loaded yet
// (it clamps the scroll before the page has its full width). A second display of the same
// position, with the section now loaded, lands on the right page.
async function displayAt(target) {
  const { rendition } = session;
  await rendition.display(target);
  if (typeof target === 'string' && target.startsWith('epubcfi(')) await rendition.display(target);
}

// ---------- API for feature modules ----------

export const api = {
  get session() { return session; },
  get root() { return els.reader; },
  display: (target) => (session ? displayAt(target) : undefined),
  positionOf: (cfi) => (session?.locationsReady ? session.epub.locations.percentageFromCfi(cfi) : null),
  chapterLabel: (href) => currentTocEntry(href)?.label || '',
  closePanels: () => closePanels(),
  updateSettings: (patch) => updateReaderSettings(patch),
  recreate: () => recreateRendition(),
  refreshPanels: () => refreshNavigatorTabs(),
  openSearch: (query) => openPanel('search', { query }),
  nextPage: () => nextPage(),
  startMode: (mode) => startMode(mode),
  endMode: (mode) => endMode(mode),
};

// ---------- DOM ----------

function iconButton(iconName, label, onClick, extraClass = '') {
  return h('button', {
    class: `icon-btn ${extraClass}`, type: 'button', 'aria-label': label, title: label, onclick: onClick,
  }, icon(iconName));
}

function buildDom() {
  const view = document.getElementById('reader-view');
  const title = h('div', { class: 'reader-title' });
  const chapter = h('div', { class: 'reader-chapter' });
  const slider = h('input', {
    type: 'range', min: '0', max: '1000', step: '1', value: '0', class: 'reader-slider', disabled: true, 'aria-label': 'Book position',
  });
  const sliderLabel = h('span', { class: 'slider-label num' });
  const statusChapter = h('span', { class: 'status-chapter' });
  const statusClock = h('span', { class: 'status-clock num' });
  const statusPercent = h('span', { class: 'status-percent num' });
  const tocList = h('nav', { class: 'toc-list' });
  const navigatorBody = h('div', { class: 'panel-body' });
  const searchBody = h('div', { class: 'panel-body' });
  const settingsBody = h('div', { class: 'panel-body reader-settings-body' });
  const bookmarkButton = iconButton('bookmark', 'Bookmark this page', () => readerAnnotations.toggleBookmark(api));
  const moreButton = iconButton('more', 'More', () => openMenu(moreButton, [
    supportsFullscreen() ? { label: 'Full screen', icon: 'fullscreen', onClick: () => toggleFullscreen().catch(() => {}) } : null,
    supportsSpeech ? { label: 'Read aloud', icon: 'volume', onClick: () => startReadAloud(api) } : null,
    { label: 'Auto page turn', icon: 'autoTurn', onClick: () => startAutoTurn(api) },
    { label: 'Text replacement…', icon: 'replace', onClick: () => openReplaceRules(api) },
    { label: 'Export notes (Markdown)', icon: 'download', onClick: () => readerAnnotations.exportNotes(api) },
  ]));

  const panelHeader = (heading) => h('div', { class: 'panel-header' }, h('h2', {}, heading),
    iconButton('x', 'Close', closePanels));

  const reader = h('div', { class: 'reader' },
    h('div', { class: 'reader-stage', id: 'reader-stage' }),
    h('div', { class: 'reader-dim' }),
    h('div', { class: 'reader-status' }, statusChapter, h('span', { class: 'status-right' }, statusClock, statusPercent)),
    h('header', { class: 'reader-top' },
      iconButton('back', 'Back to library', () => history.back()),
      h('div', { class: 'reader-heading' }, title, chapter),
      iconButton('search', 'Search in book', () => openPanel('search')),
      bookmarkButton,
      iconButton('toc', 'Contents, bookmarks & notes', () => openPanel('navigator')),
      iconButton('type', 'Display settings', () => openPanel('settings')),
      moreButton),
    h('footer', { class: 'reader-bottom' },
      iconButton('chevronLeft', 'Previous page', () => turn(-1)),
      slider,
      sliderLabel,
      iconButton('chevronRight', 'Next page', () => turn(1))),
    h('div', { class: 'reader-floating', hidden: true }),
    h('div', { class: 'panel-backdrop', onclick: closePanels }),
    h('aside', { class: 'reader-panel panel-left', 'aria-label': 'Contents, bookmarks & notes' }, panelHeader('Navigate'), navigatorBody),
    h('aside', { class: 'reader-panel panel-right', 'aria-label': 'Search in book' }, panelHeader('Search'), searchBody),
    h('aside', { class: 'reader-panel panel-bottom', 'aria-label': 'Display settings' }, panelHeader('Display'), settingsBody));

  view.replaceChildren(reader);

  slider.addEventListener('input', () => { sliderLabel.textContent = formatPercent(slider.value / 1000, 1); });
  slider.addEventListener('change', () => {
    if (!session?.locationsReady) return;
    const cfi = session.epub.locations.cfiFromPercentage(slider.value / 1000);
    if (cfi) displayAt(cfi);
  });

  els = {
    view, reader, stage: reader.querySelector('.reader-stage'), title, chapter, slider, sliderLabel,
    statusChapter, statusClock, statusPercent, tocList, navigatorBody, searchBody, settingsBody, bookmarkButton,
    floating: reader.querySelector('.reader-floating'),
  };
}

// ---------- Panels & chrome ----------

const setChromeVisible = (visible) => els.view.classList.toggle('chrome-visible', visible);
const toggleChrome = () => setChromeVisible(!els.view.classList.contains('chrome-visible'));

let navigatorTabs = null;

function refreshNavigatorTabs() {
  if (els.view.classList.contains('panel-navigator-open')) navigatorTabs?.render();
}

function openPanel(name, { query = null } = {}) {
  closePanels();
  if (name === 'settings') setChildren(els.settingsBody, renderDisplaySettings(api));
  if (name === 'search') setChildren(els.searchBody, renderSearchPanel(api, query));
  if (name === 'navigator') {
    navigatorTabs = tabs([
      { id: 'contents', label: 'Contents', render: () => els.tocList },
      { id: 'bookmarks', label: 'Bookmarks', render: () => readerAnnotations.renderAnnotationList(api, 'bookmarks') },
      { id: 'notes', label: 'Highlights & notes', render: () => readerAnnotations.renderAnnotationList(api, 'marks') },
    ], { active: navigatorTabs?.active || 'contents' });
    setChildren(els.navigatorBody, navigatorTabs.root);
    requestAnimationFrame(() => els.tocList.querySelector('.current')?.scrollIntoView({ block: 'center' }));
  }
  els.view.classList.add('panel-open', `panel-${name}-open`);
}

function closePanels() {
  els.view.classList.remove('panel-open', 'panel-navigator-open', 'panel-search-open', 'panel-settings-open');
}

// ---------- Floating toolbar (Read aloud, Auto page turn) ----------

function startMode(mode) {
  endMode();
  activeMode = mode;
  setChildren(els.floating, mode.toolbar);
  els.floating.hidden = false;
}

// Ends the given mode (or whichever is running) and lets it clean up.
function endMode(mode = activeMode) {
  if (!activeMode || mode !== activeMode) return;
  activeMode = null;
  els.floating.hidden = true;
  els.floating.replaceChildren();
  mode.stop();
}

// Tap zone shortcut: stops the mode when it is running, otherwise starts it.
function toggleMode(name, start) {
  if (activeMode?.name === name) endMode();
  else start(api);
}

// ---------- Styling ----------

function injectCss(doc) {
  let style = doc.getElementById(STYLE_ID);
  if (!style) {
    style = doc.createElement('style');
    style.id = STYLE_ID;
    doc.head?.append(style);
  }
  style.textContent = session.css;
}

async function applyStyles({ relayout = true } = {}) {
  if (!session) return;
  const settings = state.settings.reader;
  const [fontUrl, backgroundImageUrl] = await Promise.all([
    getAssetUrl(customFontAssetId(settings.fontFamily)),
    getAssetUrl(settings.backgroundImageId),
  ]);
  session.css = buildBookCss(settings, { fontUrl });
  Object.entries(readerSurface(settings, { backgroundImageUrl })).forEach(([key, value]) => els.view.style.setProperty(key, value));
  els.view.dataset.tone = isDarkColor(settings.usePublisherColors ? '#ffffff' : settings.backgroundColor) ? 'dark' : 'light';
  els.view.classList.toggle('hide-status', !settings.showStatusBar);
  session.rendition?.getContents().forEach((contents) => injectCss(contents.document));
  if (relayout && session.lastLocation) {
    const cfi = session.lastLocation.start.cfi;
    session.rendition.resize();
    await displayAt(cfi);
  }
}

async function updateReaderSettings(patch) {
  await state.setReaderSettings(patch);
  const keys = Object.keys(patch);
  if ('keepAwake' in patch) setKeepAwake(patch.keepAwake);
  if (keys.some((key) => RENDITION_KEYS.includes(key))) await recreateRendition();
  else await applyStyles({ relayout: keys.some((key) => !REPAINT_ONLY_KEYS.has(key)) });
}

// ---------- Table of contents ----------

function renderToc(toc) {
  session.flatToc = [];
  const build = (items, depth) => h('ul', { class: depth ? 'toc-sub' : '' }, items.map((item) => {
    const entry = { label: (item.label || '').trim(), href: item.href, base: (item.href || '').split('#')[0] };
    entry.node = h('button', {
      class: 'toc-item', type: 'button', style: `--depth:${depth}`,
      onclick: () => {
        closePanels();
        session.rendition.display(item.href);
      },
    }, entry.label || 'Untitled');
    session.flatToc.push(entry);
    return h('li', {}, entry.node, item.subitems?.length ? build(item.subitems, depth + 1) : null);
  }));
  setChildren(els.tocList, toc.length ? build(toc, 0) : h('p', { class: 'hint' }, 'This book has no table of contents.'));
}

function currentTocEntry(href) {
  if (!session?.flatToc?.length || !href) return null;
  const base = href.split('#')[0];
  return session.flatToc.find((entry) => entry.base && (base.endsWith(entry.base) || entry.base.endsWith(base))) || null;
}

// ---------- Navigation ----------

// Uses currentLocation() (computed now) because the "relocated" event can arrive late.
const currentStartCfi = () => session?.rendition.currentLocation()?.start?.cfi;

// Turns one page (direction 1 = forward, -1 = back). Plays the page turn animation only when
// the page really changed, so nothing moves at the first or last page. Resolves whether it moved.
async function turn(direction) {
  if (!session) return false;
  const before = currentStartCfi();
  await (direction > 0 ? session.rendition.next() : session.rendition.prev());
  const hasMoved = Boolean(currentStartCfi()) && currentStartCfi() !== before;
  const { flow, pageAnimation } = state.settings.reader;
  if (hasMoved && flow === 'paginated') playPageTurn(els.stage, pageAnimation, direction);
  return hasMoved;
}

// Turns one page forward and waits until it shows. Resolves false at the end of the book.
async function nextPage() {
  const before = currentStartCfi();
  if (await turn(1)) return true;
  // Entering a new chapter can update the location a little later.
  for (let waited = 0; waited < PAGE_TURN_TIMEOUT_MS; waited += PAGE_TURN_POLL_MS) {
    if (currentStartCfi() && currentStartCfi() !== before) return true;
    await new Promise((resolve) => { setTimeout(resolve, PAGE_TURN_POLL_MS); }); // eslint-disable-line no-await-in-loop
  }
  return false;
}

function handleKey(event) {
  if (!session || event.defaultPrevented) return;
  noteReadingActivity();
  if (event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  if (['ArrowRight', 'PageDown'].includes(event.key) || (event.key === ' ' && !event.shiftKey)) {
    event.preventDefault();
    turn(1);
  } else if (['ArrowLeft', 'PageUp'].includes(event.key) || (event.key === ' ' && event.shiftKey)) {
    event.preventDefault();
    turn(-1);
  }
}

// Runs after the current event so annotation (mark) click handlers get to claim the tap first.
function handleTap(event) {
  if (!session || event.target?.closest?.('a[href]')) return;
  noteReadingActivity();
  const selection = event.view?.getSelection?.();
  if (selection && !selection.isCollapsed && selection.toString().trim()) return;
  const frameRect = event.view?.frameElement?.getBoundingClientRect();
  const clientX = (frameRect ? frameRect.left : 0) + event.clientX;
  const clientY = (frameRect ? frameRect.top : 0) + event.clientY;
  setTimeout(() => resolveTap(clientX, clientY), 0);
}

// What each tap zone action does (ids from reader-tap-zones.js).
const TAP_HANDLERS = {
  prev: () => turn(-1),
  next: () => turn(1),
  menu: () => toggleChrome(),
  bookmark: () => readerAnnotations.toggleBookmark(api),
  readAloud: () => toggleMode('readAloud', startReadAloud),
  autoTurn: () => toggleMode('autoTurn', startAutoTurn),
  none: () => {},
};

function resolveTap(clientX, clientY) {
  if (!session) return;
  if (session.swipeHandled || readerAnnotations.consumeTap()) {
    session.swipeHandled = false;
    return;
  }
  if (els.view.classList.contains('panel-open')) {
    closePanels();
    return;
  }
  // Scroll mode has no pages to turn: any tap shows or hides the menu.
  if (state.settings.reader.flow !== 'paginated') {
    toggleChrome();
    return;
  }
  const stageRect = els.stage.getBoundingClientRect();
  const zone = zoneAt((clientX - stageRect.left) / stageRect.width, (clientY - stageRect.top) / stageRect.height);
  TAP_HANDLERS[tapZonesOf(state.settings.reader)[zone]]();
}

function attachGestures(contents) {
  const doc = contents.document;
  let start = null;
  doc.addEventListener('touchstart', (event) => {
    const touch = event.changedTouches[0];
    start = { x: touch.screenX, y: touch.screenY, time: Date.now() };
  }, { passive: true });
  doc.addEventListener('touchend', (event) => {
    if (!start || state.settings.reader.flow !== 'paginated') return;
    const touch = event.changedTouches[0];
    const dx = touch.screenX - start.x;
    const dy = touch.screenY - start.y;
    const hasSelection = !doc.getSelection()?.isCollapsed;
    if (!hasSelection && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - start.time < 700) {
      session.swipeHandled = true;
      setTimeout(() => { if (session) session.swipeHandled = false; }, 400);
      turn(dx < 0 ? 1 : -1);
    }
    start = null;
  }, { passive: true });
}

function onContentLoaded(contents) {
  applyRulesToDocument(contents.document, session.compiledRules);
  injectCss(contents.document);
  attachGestures(contents);
}

// ---------- Progress ----------

function updateProgressUi(location) {
  const entry = currentTocEntry(location.start.href);
  const label = entry?.label || '';
  els.chapter.textContent = label;
  els.statusChapter.textContent = label;
  session.flatToc?.forEach((item) => item.node?.classList.toggle('current', item === entry));
  readerAnnotations.updateBookmarkButton(api, els.bookmarkButton);

  const percentage = api.positionOf(location.start.cfi);
  if (percentage == null) {
    els.statusPercent.textContent = '';
    els.sliderLabel.textContent = 'Calculating…';
    return null;
  }
  els.statusPercent.textContent = formatPercent(percentage, 1);
  els.slider.value = String(Math.round(percentage * 1000));
  els.sliderLabel.textContent = formatPercent(percentage, 1);
  return percentage;
}

function scheduleSave(location, percentage) {
  clearTimeout(session.saveTimer);
  const { record } = session;
  const status = location.atEnd || record.status === 'finished' ? 'finished' : 'reading';
  session.pendingSave = {
    cfi: location.start.cfi,
    progress: percentage ?? record.progress ?? 0,
    lastReadAt: Date.now(),
    status,
    finishedAt: finishedAtFor(record, status),
  };
  session.saveTimer = setTimeout(flushSave, SAVE_DELAY_MS);
}

async function flushSave() {
  if (!session?.pendingSave) return;
  clearTimeout(session.saveTimer);
  const patch = session.pendingSave;
  session.pendingSave = null;
  const updated = await state.updateBook(session.record.id, patch, { silent: true });
  if (updated && session) session.record = updated;
}

async function loadLocations(epub, bookId, { isCached = true } = {}) {
  await epub.ready;
  const cached = isCached ? await db.get('locations', bookId) : null;
  if (cached?.data) epub.locations.load(cached.data);
  else {
    await epub.locations.generate(LOCATION_CHARS);
    if (isCached) await db.put('locations', { id: bookId, data: epub.locations.save() });
  }
  if (session?.epub !== epub) return;
  session.locationsReady = true;
  els.slider.disabled = false;
  if (session.lastLocation) scheduleSave(session.lastLocation, updateProgressUi(session.lastLocation));
}

// ---------- Rendition ----------

async function createRendition(cfi) {
  const { flow, twoPages, pageGap } = state.settings.reader;
  const scrolled = flow === 'scrolled';
  els.stage.replaceChildren();
  els.view.classList.toggle('is-scrolled', scrolled);
  session.compiledRules = compileRules(state.settings.replaceRules, session.record.id);
  const rendition = session.epub.renderTo(els.stage, {
    width: '100%',
    height: '100%',
    flow: scrolled ? 'scrolled' : 'paginated',
    manager: scrolled ? 'continuous' : 'default',
    spread: scrolled || !twoPages ? 'none' : 'auto',
    minSpreadWidth: 900,
    gap: pageGap,
    allowScriptedContent: false,
  });
  session.rendition = rendition;
  rendition.hooks.content.register(onContentLoaded);
  rendition.on('relocated', (location) => {
    if (!session) return;
    // Statistics: a page turn (not the first display). Scroll mode reports every scroll, so no pages there.
    const hasMoved = session.lastLocation && session.lastLocation.start.cfi !== location.start.cfi;
    if (hasMoved) noteReadingActivity({ isPageTurn: state.settings.reader.flow === 'paginated' });
    session.lastLocation = location;
    scheduleSave(location, updateProgressUi(location));
  });
  rendition.on('click', handleTap);
  rendition.on('keydown', handleKey);
  await applyStyles({ relayout: false });
  await readerAnnotations.attach(api);
  try {
    await displayAt(cfi || undefined);
  } catch {
    await rendition.display();
  }
}

async function recreateRendition() {
  if (!session) return;
  const cfi = session.lastLocation?.start.cfi || session.record.cfi;
  endMode();
  session.rendition.destroy();
  await createRendition(cfi);
}

// ---------- Open / close ----------

function showLibraryView() {
  closePanels();
  els.view.hidden = true;
  els.stage.replaceChildren();
  document.getElementById('library-view').hidden = false;
  document.body.classList.remove('is-reading');
  document.title = 'Bookshelf';
  stopClock?.();
  setKeepAwake(false);
}

// `isGuest`: a book opened from a link that is not in the library (open-link.js). Nothing about
// it is saved: no reading time, no location cache, no annotations (progress saves find no record).
export async function openReader(record, file, { onClose, isGuest = false }) {
  if (!els) buildDom();
  if (session) await closeReader({ fromHistory: true });

  els.title.textContent = record.title;
  [els.chapter, els.statusChapter, els.statusPercent].forEach((node) => { node.textContent = ''; });
  els.slider.disabled = true;
  els.slider.value = '0';
  els.tocList.replaceChildren();
  navigatorTabs = null;
  resetSearch();
  closePanels();
  setChromeVisible(false);

  document.getElementById('library-view').hidden = true;
  els.view.hidden = false;
  document.body.classList.add('is-reading');
  document.title = `${record.title} · Bookshelf`;
  history.pushState({ reader: record.id }, '');
  stopClock = startClock(els.statusClock);
  setKeepAwake(state.settings.reader.keepAwake);

  try {
    const epub = window.ePub(await file.arrayBuffer());
    session = {
      record, epub, flatToc: [], locationsReady: false, lastLocation: null, onClose, isGuest,
    };
    epub.loaded.navigation.then((navigation) => {
      if (session?.epub === epub) renderToc(navigation.toc || []);
    }).catch(() => {});
    await createRendition(record.cfi);
    if (!isGuest) startReadingTracker(record.id);
    loadLocations(epub, record.id, { isCached: !isGuest }).catch((error) => console.warn('Location calculation failed', error));
    session.record = await state.updateBook(record.id, {
      lastReadAt: Date.now(),
      status: record.status === 'finished' ? 'finished' : 'reading',
    }, { silent: true }) || record;
  } catch (error) {
    console.error(error);
    toast(`Could not open this book: ${error.message || error}`, { duration: 6000 });
    try {
      session?.epub?.destroy();
    } catch { /* ignore */ }
    session = null;
    showLibraryView();
    if (history.state?.reader) history.back();
  }
}

export async function closeReader({ fromHistory = false } = {}) {
  if (!session) return;
  const current = session;
  await flushSave();
  endMode();
  await stopReadingTracker();
  readerAnnotations.detach();
  session = null;
  try {
    current.rendition?.destroy();
    current.epub?.destroy();
  } catch (error) {
    console.warn(error);
  }
  showLibraryView();
  if (!fromHistory && history.state?.reader) history.back();
  state.emit('books');
  current.onClose?.();
}

export const isReaderOpen = () => Boolean(session);

document.addEventListener('keydown', (event) => {
  if (session && !els.view.hidden) handleKey(event);
});
