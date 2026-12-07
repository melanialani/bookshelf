// Library view: shelves, categories, filters (author/tag/series), search, sort,
// grid/list views, multi-select, and book details.

import * as db from './db.js';
import { state, statusPatch } from './state.js';
import {
  h, openMenu, openModal, pickFromList, confirmDialog, toast, setChildren,
} from './ui.js';
import { icon } from './icons.js';
import { SHELF_TONES, colorForName, toneStyle } from './colors.js';
import {
  formatNumber, formatPercent, formatDate, formatBytes, daysSince,
} from './format.js';
import { addFolder, importFiles, openFoldersModal } from './folders.js';
import {
  NO_CATEGORY, categoryIcon, categoryTone, createCategory, renameCategory, deleteCategory, chooseCategory, categorySelect,
} from './categories.js';
import { exportBackup, restoreBackup } from './backup.js';
import { openSettingsModal } from './settings.js';
import { openDictionary } from './dictionary-view.js';
import { openVocabulary } from './vocabulary-view.js';
import { openReadingStats } from './stats-view.js';
import { getBackupStatus, snoozeBackupReminder } from './storage-guard.js';

const PAGE_SIZE = 120;
const LONG_PRESS_MS = 500;

const SORTS = [
  ['recent-read', 'Recently read'],
  ['recent-added', 'Recently added'],
  ['title', 'Title A–Z'],
  ['author', 'Author A–Z'],
  ['series', 'Series'],
  ['progress', 'Progress'],
];

const SHELVES = [
  ['all', 'All books', 'book'],
  ['reading', 'Reading', 'bookOpen'],
  ['unread', 'Unread', 'circle'],
  ['finished', 'Finished', 'circleCheck'],
];

const view = {
  shelf: 'all',
  query: '',
  author: null,
  tag: null,
  series: null,
  selecting: false,
  selected: new Set(),
};

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const searchCache = new WeakMap();
const coverUrls = new Map();
// Covers revealed with the eye button stay visible until the page reloads.
const revealedCoverIds = new Set();
let els = {};
let handlers = {};
let currentList = [];
let renderedCount = 0;
let renderQueued = false;
let coverObserver;
let pageObserver;

// ---------- Filtering & sorting ----------

const authorLine = (book) => (book.authors?.length ? book.authors.join(', ') : 'Unknown author');

function searchText(book) {
  let text = searchCache.get(book);
  if (!text) {
    text = [book.title, ...(book.authors || []), book.series || '', ...(book.tags || [])].join(' \u0001 ').toLowerCase();
    searchCache.set(book, text);
  }
  return text;
}

function matchesShelf(book, shelf) {
  if (shelf === 'all') return true;
  if (shelf === 'reading' || shelf === 'unread' || shelf === 'finished') return book.status === shelf;
  if (shelf === 'missing') return book.missing;
  if (shelf === `cat:${NO_CATEGORY}`) return !book.categoryId;
  if (shelf.startsWith('cat:')) return book.categoryId === shelf.slice(4);
  return true;
}

function filteredBooks({ ignore } = {}) {
  const terms = view.query.toLowerCase().split(/\s+/).filter(Boolean);
  return [...state.books.values()].filter((book) => matchesShelf(book, view.shelf)
    && (ignore === 'author' || !view.author || book.authors?.includes(view.author))
    && (ignore === 'tag' || !view.tag || book.tags?.includes(view.tag))
    && (ignore === 'series' || !view.series || book.series === view.series)
    && (!terms.length || terms.every((term) => searchText(book).includes(term))));
}

const byTitle = (a, b) => collator.compare(a.title, b.title);
const byAuthor = (a, b) => collator.compare(a.authorSort || a.authors?.[0] || '~', b.authorSort || b.authors?.[0] || '~');
const bySeries = (a, b) => collator.compare(a.series || '', b.series || '') || (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0);

const SORTERS = {
  'recent-read': (a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0) || (b.addedAt || 0) - (a.addedAt || 0),
  'recent-added': (a, b) => (b.addedAt || 0) - (a.addedAt || 0) || byTitle(a, b),
  title: byTitle,
  author: (a, b) => byAuthor(a, b) || bySeries(a, b) || byTitle(a, b),
  series: (a, b) => (Number(!a.series) - Number(!b.series)) || bySeries(a, b) || byTitle(a, b),
  progress: (a, b) => (b.progress || 0) - (a.progress || 0) || byTitle(a, b),
};

// ---------- Covers ----------

function placeholderCover(book) {
  return h('div', { class: 'cover-placeholder', style: toneStyle(colorForName(book.title)) },
    h('span', { class: 'ph-title' }, book.title),
    h('span', { class: 'ph-author' }, book.authors?.[0] || ''));
}

async function loadCover(img) {
  const { coverId } = img.dataset;
  let url = coverUrls.get(coverId);
  if (!url) {
    const row = await db.get('covers', coverId);
    if (!row?.blob) {
      img.parentElement?.replaceChildren(placeholderCover(state.books.get(coverId) || { title: '' }));
      return;
    }
    url = URL.createObjectURL(row.blob);
    coverUrls.set(coverId, url);
  }
  img.src = url;
}

export function forgetCover(id) {
  const url = coverUrls.get(id);
  if (url) URL.revokeObjectURL(url);
  coverUrls.delete(id);
}

function isCoverHidden(bookId) {
  return state.settings.blurCovers && !revealedCoverIds.has(bookId);
}

// A deliberate tap on the eye shows the cover; a plain tap on the card still opens the book.
function revealButton() {
  return h('button', {
    class: 'cover-reveal', type: 'button', title: 'Reveal cover', 'aria-label': 'Reveal cover', dataset: { action: 'reveal-cover' },
  }, icon('eye', 20), h('span', { class: 'cover-reveal-text' }, 'Cover hidden'));
}

// Unblurs every copy of this book's cover on screen (grid or list, and the details dialog).
function revealCover(bookId) {
  revealedCoverIds.add(bookId);
  document.querySelectorAll('.cover-blurred').forEach((wrap) => {
    if (wrap.dataset.coverOf !== bookId) return;
    wrap.classList.remove('cover-blurred');
    wrap.querySelector('.cover-reveal')?.remove();
  });
}

function coverElement(book, className = 'cover') {
  const wrap = h('div', { class: className, dataset: { coverOf: book.id } });
  if (book.hasCover && state.settings.coverMode !== 'off') {
    const img = h('img', { alt: '', decoding: 'async', dataset: { coverId: book.id } });
    if (coverUrls.has(book.id)) img.src = coverUrls.get(book.id);
    else coverObserver.observe(img);
    wrap.append(img);
    if (isCoverHidden(book.id)) {
      wrap.classList.add('cover-blurred');
      wrap.append(revealButton());
    }
  } else {
    wrap.append(placeholderCover(book));
  }
  if (book.missing) wrap.append(h('span', { class: 'cover-badge badge-warn', title: 'File not found' }, icon('alert', 14), 'Missing'));
  return wrap;
}

// ---------- Book items ----------

function progressElement(book) {
  if (book.status === 'finished') return h('div', { class: 'book-progress finished' }, icon('circleCheck', 14), 'Finished');
  if (!book.progress) return h('div', { class: 'book-progress not-started' }, book.status === 'reading' ? 'Started' : 'Unread');
  return h('div', { class: 'book-progress' },
    h('div', { class: 'progress-track small' }, h('div', { class: 'progress-fill', style: `width:${Math.round(book.progress * 100)}%` })),
    h('span', { class: 'num' }, formatPercent(book.progress)));
}

function selectMark(book) {
  return h('span', { class: `select-mark ${view.selected.has(book.id) ? 'on' : ''}` }, icon('check', 14));
}

function gridItem(book) {
  return h('div', {
    class: `book-card ${view.selected.has(book.id) ? 'selected' : ''}`, dataset: { id: book.id }, role: 'button', tabindex: '0',
  },
  coverElement(book),
  h('div', { class: 'book-card-text' },
    h('div', { class: 'book-title', title: book.title }, book.title),
    h('div', { class: 'book-author' }, authorLine(book))),
  progressElement(book),
  view.selecting ? selectMark(book) : h('button', {
    class: 'card-info icon-btn', type: 'button', 'aria-label': 'Book details', dataset: { action: 'info' },
  }, icon('info', 18)));
}

// Author / series / tag buttons. Clicks are handled by delegation through data-action.
function authorButtons(book) {
  if (!book.authors?.length) return h('span', { class: 'muted' }, 'Unknown author');
  return book.authors.map((author) => h('button', { class: 'link', type: 'button', dataset: { action: 'author', value: author } }, author));
}

function seriesButton(book) {
  if (!book.series) return null;
  return h('button', { class: 'link series-link', type: 'button', dataset: { action: 'series', value: book.series } },
    icon('layers', 13), book.series, book.seriesIndex != null ? ` #${formatNumber(book.seriesIndex)}` : '');
}

function tagChips(book, limit = Infinity) {
  if (!book.tags?.length) return null;
  return h('div', { class: 'chips' }, book.tags.slice(0, limit).map((tag) => h('button', {
    class: 'chip toned', type: 'button', style: toneStyle(colorForName(tag)), dataset: { action: 'tag', value: tag },
  }, icon('tag', 13), tag)));
}

function listItem(book) {
  const categoryName = state.categoryName(book.categoryId);
  return h('div', {
    class: `book-row ${view.selected.has(book.id) ? 'selected' : ''}`, dataset: { id: book.id }, role: 'button', tabindex: '0',
  },
  view.selecting ? selectMark(book) : null,
  coverElement(book, 'cover cover-small'),
  h('div', { class: 'book-row-main' },
    h('div', { class: 'book-title' }, book.title),
    h('div', { class: 'book-row-authors' }, authorButtons(book)),
    seriesButton(book),
    book.description ? h('p', { class: 'book-description' }, book.description) : null,
    tagChips(book, 8)),
  h('div', { class: 'book-row-side' },
    progressElement(book),
    categoryName ? h('span', { class: 'badge toned', style: toneStyle(categoryTone(book.categoryId)) },
      icon(categoryIcon(book.categoryId), 12), categoryName) : null,
    view.selecting ? null : h('button', {
      class: 'icon-btn', type: 'button', 'aria-label': 'Book details', dataset: { action: 'info' },
    }, icon('info', 18))));
}

// ---------- Rendering ----------

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    render();
  });
}

function shelfCounts() {
  const counts = {
    all: 0, reading: 0, unread: 0, finished: 0, missing: 0, [NO_CATEGORY]: 0,
  };
  state.books.forEach((book) => {
    counts.all += 1;
    counts[book.status] = (counts[book.status] || 0) + 1;
    if (book.missing) counts.missing += 1;
    const key = book.categoryId || NO_CATEGORY;
    counts[`cat:${key}`] = (counts[`cat:${key}`] || 0) + 1;
  });
  return counts;
}

// tone: accent color id (js/colors.js) for the icon and the active highlight.
function sideItem(key, label, iconName, tone, count, menuItems) {
  const row = h('div', { class: `side-row ${view.shelf === key ? 'active' : ''}`, style: toneStyle(tone) },
    h('button', { class: 'side-item', type: 'button', onclick: () => setShelf(key) },
      h('span', { class: 'side-icon' }, icon(iconName, 18)), h('span', { class: 'side-label' }, label), h('span', { class: 'side-count num' }, formatNumber(count || 0))));
  if (menuItems) {
    const more = h('button', { class: 'icon-btn side-more', type: 'button', 'aria-label': `${label} actions` }, icon('more', 16));
    more.addEventListener('click', (event) => {
      event.stopPropagation();
      openMenu(more, menuItems);
    });
    row.append(more);
  }
  return row;
}

function renderSidebar(counts) {
  const categories = state.sortedCategories();
  setChildren(els.sidebar,
    h('div', { class: 'side-group' },
      SHELVES.map(([key, label, iconName]) => sideItem(key, label, iconName, SHELF_TONES[key], counts[key])),
      counts.missing ? sideItem('missing', 'Missing files', 'alert', SHELF_TONES.missing, counts.missing) : null),
    h('div', { class: 'side-group' },
      h('div', { class: 'side-heading' }, h('span', {}, 'Categories'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'New category', onclick: () => createCategory() }, icon('plus', 16))),
      categories.map((category) => sideItem(`cat:${category.id}`, category.name, categoryIcon(category.id),
        categoryTone(category.id), counts[`cat:${category.id}`],
        category.builtin ? null : [
          { label: 'Rename', icon: 'edit', onClick: () => renameCategory(category) },
          { label: 'Delete category', icon: 'trash', danger: true, onClick: () => handleDeleteCategory(category) },
        ])),
      sideItem(`cat:${NO_CATEGORY}`, 'No category', 'inbox', categoryTone(NO_CATEGORY), counts[`cat:${NO_CATEGORY}`])),
    h('div', { class: 'side-group' },
      h('button', { class: 'side-item', type: 'button', onclick: () => { closeDrawer(); openFoldersModal(); } },
        icon('folder', 18), h('span', { class: 'side-label' }, 'Folders & rescan'), h('span', { class: 'side-count num' }, formatNumber(state.roots.size)))),
  );
}

function filterButton(label, iconName, value, onPick, onClear) {
  if (value) {
    return h('span', { class: 'filter-chip active' }, icon(iconName, 14), h('span', { class: 'filter-chip-label' }, value),
      h('button', { class: 'chip-clear', type: 'button', 'aria-label': `Clear ${label}`, onclick: onClear }, icon('x', 14)));
  }
  return h('button', { class: 'filter-chip', type: 'button', onclick: onPick }, icon(iconName, 14), label, icon('chevronDown', 14));
}

function openSortMenu(event) {
  openMenu(event.currentTarget, SORTS.map(([value, label]) => ({
    label,
    icon: value === state.settings.librarySort ? 'check' : null,
    onClick: () => {
      resetScroll();
      state.setSettings({ librarySort: value });
    },
  })));
}

function renderFilterBar(total) {
  const sortLabel = SORTS.find(([value]) => value === state.settings.librarySort)?.[1] || SORTS[0][1];
  setChildren(els.filters,
    h('button', { class: 'filter-chip', type: 'button', 'aria-label': `Sort: ${sortLabel}`, onclick: openSortMenu },
      icon('list', 14), sortLabel, icon('chevronDown', 14)),
    filterButton('Author', 'user', view.author, () => pickFacet('author'), () => setFilter('author', null)),
    filterButton('Tag', 'tag', view.tag, () => pickFacet('tag'), () => setFilter('tag', null)),
    filterButton('Series', 'layers', view.series, () => pickFacet('series'), () => setFilter('series', null)),
    h('span', { class: 'filter-spacer' }),
    h('span', { class: 'result-count' }, h('span', { class: 'num' }, formatNumber(total)), total === 1 ? ' book' : ' books'),
    h('button', { class: `btn small ${view.selecting ? 'primary' : ''}`, type: 'button', onclick: toggleSelecting },
      icon('select', 16), view.selecting ? 'Done' : 'Select'),
  );
}

function renderSelectionBar() {
  els.selectionBar.hidden = !view.selecting;
  if (!view.selecting) return;
  const count = view.selected.size;
  const none = count === 0;
  setChildren(els.selectionBar, 
    h('span', { class: 'selection-count' }, h('span', { class: 'num' }, formatNumber(count)), ' selected'),
    h('button', { class: 'btn small', type: 'button', onclick: selectAllVisible }, `Select all (${formatNumber(currentList.length)})`),
    none ? null : h('button', { class: 'btn small', type: 'button', onclick: clearSelection }, 'Clear'),
    h('span', { class: 'filter-spacer' }),
    h('button', { class: 'btn small', type: 'button', disabled: none, onclick: moveSelectedToCategory }, icon('tag', 16), 'Category'),
    h('button', {
      class: 'btn small', type: 'button', disabled: none,
      onclick: (event) => openMenu(event.currentTarget, [
        { label: 'Mark as finished', icon: 'circleCheck', onClick: () => markSelected('finished') },
        { label: 'Mark as reading', icon: 'bookOpen', onClick: () => markSelected('reading') },
        { label: 'Mark as unread', icon: 'circle', onClick: () => markSelected('unread') },
      ]),
    }, icon('check', 16), 'Mark'),
    h('button', { class: 'btn small danger', type: 'button', disabled: none, onclick: removeSelected }, icon('trash', 16), 'Remove'),
  );
}

async function renderBanner() {
  const { isDue, lastBackupAt } = await getBackupStatus();
  if (!isDue || !state.books.size) {
    els.banner.replaceChildren();
    return;
  }
  els.banner.replaceChildren(h('div', { class: 'banner' },
    icon('shield', 18),
    h('span', { class: 'banner-text' }, lastBackupAt
      ? `Last backup was ${formatNumber(daysSince(lastBackupAt))} days ago. Your library lives only in this browser.`
      : 'Your library lives only in this browser. Back it up so you don’t lose progress, categories, and notes.'),
    h('button', { class: 'btn small', type: 'button', onclick: async () => { await snoozeBackupReminder(); renderBanner(); } }, 'Later'),
    h('button', { class: 'btn small primary', type: 'button', onclick: async () => { await exportBackup(); renderBanner(); } }, icon('download', 16), 'Back up now')));
}

function renderEmpty() {
  if (state.books.size) {
    els.empty.replaceChildren(h('div', { class: 'empty' }, icon('search', 32), h('p', {}, 'No books match these filters.'),
      h('button', { class: 'btn', type: 'button', onclick: resetFilters }, 'Clear filters')));
    return;
  }
  els.empty.replaceChildren(h('div', { class: 'empty welcome' },
    icon('bookOpen', 40),
    h('h2', {}, 'Your library is empty'),
    h('p', {}, 'Add the folder where your EPUB files are. Books stay on your device. The app only reads them and remembers where they are.'),
    h('div', { class: 'button-row center' },
      h('button', { class: 'btn primary', type: 'button', onclick: () => addFolder() }, icon('folder', 18), 'Add folder'),
      h('button', { class: 'btn', type: 'button', onclick: () => importFiles() }, icon('file', 18), 'Import files'),
      h('button', { class: 'btn', type: 'button', onclick: () => restoreBackup() }, icon('upload', 18), 'Restore backup'))));
}

function appendPage() {
  const slice = currentList.slice(renderedCount, renderedCount + PAGE_SIZE);
  const makeItem = state.settings.libraryView === 'list' ? listItem : gridItem;
  els.list.append(...slice.map(makeItem));
  renderedCount += slice.length;
}

export function render() {
  const counts = shelfCounts();
  renderSidebar(counts);
  currentList = filteredBooks().sort(SORTERS[state.settings.librarySort] || SORTERS['recent-read']);
  renderFilterBar(currentList.length);
  renderSelectionBar();

  const isList = state.settings.libraryView === 'list';
  els.list.className = isList ? 'book-list' : 'book-grid';
  els.viewToggle.replaceChildren(icon(isList ? 'grid' : 'list'));
  els.viewToggle.setAttribute('aria-label', isList ? 'Show as grid' : 'Show as list');

  coverObserver.disconnect();
  const scrollTop = els.scroller.scrollTop;
  const keepCount = renderedCount;
  els.list.replaceChildren();
  renderedCount = 0;
  do appendPage(); while (renderedCount < keepCount && renderedCount < currentList.length);
  els.scroller.scrollTop = scrollTop;

  els.empty.hidden = currentList.length > 0;
  if (!currentList.length) renderEmpty();
  renderBanner();
}

// ---------- Actions ----------

function resetScroll() {
  renderedCount = 0;
  els.scroller.scrollTop = 0;
}

function setShelf(shelf) {
  view.shelf = shelf;
  resetScroll();
  closeDrawer();
  render();
}

function setFilter(key, value) {
  view[key] = value;
  resetScroll();
  render();
}

function resetFilters() {
  Object.assign(view, {
    shelf: 'all', query: '', author: null, tag: null, series: null,
  });
  els.search.value = '';
  resetScroll();
  render();
}

function pickFacet(key) {
  const counts = new Map();
  filteredBooks({ ignore: key }).forEach((book) => {
    const values = key === 'author' ? book.authors : key === 'tag' ? book.tags : (book.series ? [book.series] : []);
    (values || []).forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  });
  const items = [...counts.entries()]
    .sort((a, b) => collator.compare(a[0], b[0]))
    .map(([value, count]) => ({ value, label: value, count }));
  const titles = { author: 'Filter by author', tag: 'Filter by tag', series: 'Filter by series' };
  pickFromList({ title: titles[key], items, emptyText: `No ${key}s in these books` }).then((value) => {
    if (value) setFilter(key, value);
  });
}

function toggleSelecting() {
  view.selecting = !view.selecting;
  view.selected.clear();
  render();
}

function refreshSelectionMarks() {
  els.list.querySelectorAll('[data-id]').forEach((node) => {
    const on = view.selected.has(node.dataset.id);
    node.classList.toggle('selected', on);
    node.querySelector('.select-mark')?.classList.toggle('on', on);
  });
  renderSelectionBar();
}

function toggleSelected(id) {
  if (view.selected.has(id)) view.selected.delete(id);
  else view.selected.add(id);
  refreshSelectionMarks();
}

function selectAllVisible() {
  currentList.forEach((book) => view.selected.add(book.id));
  refreshSelectionMarks();
}

function clearSelection() {
  view.selected.clear();
  refreshSelectionMarks();
}

async function moveSelectedToCategory() {
  const categoryId = await chooseCategory(`Move ${formatNumber(view.selected.size)} books to`);
  if (categoryId === undefined) return;
  const books = [...view.selected].map((id) => ({ ...state.books.get(id), categoryId }));
  await state.saveBooks(books);
  toast(`Moved ${formatNumber(books.length)} books to ${state.categoryName(categoryId) || 'No category'}.`);
}

async function setStatus(ids, status) {
  await state.saveBooks(ids.map((id) => {
    const book = state.books.get(id);
    return { ...book, ...statusPatch(book, status) };
  }));
}

const markSelected = (status) => setStatus([...view.selected], status);

// The only place books get removed from the library. Resolves true when removed.
async function confirmRemoveBooks(ids) {
  const what = ids.length === 1 ? `“${state.books.get(ids[0])?.title}”` : `${formatNumber(ids.length)} books`;
  const confirmed = await confirmDialog({
    title: 'Remove from library',
    message: `Remove ${what} from the library? Reading progress, highlights, and notes are deleted. The files on your device are not touched, and a rescan adds them back as new.`,
    confirmLabel: 'Remove',
  });
  if (!confirmed) return false;
  ids.forEach((id) => {
    forgetCover(id);
    view.selected.delete(id);
  });
  await state.deleteBooks(ids);
  return true;
}

const removeSelected = () => confirmRemoveBooks([...view.selected]);

async function handleDeleteCategory(category) {
  const shelf = `cat:${category.id}`;
  if (await deleteCategory(category) && view.shelf === shelf) setShelf('all');
}

// ---------- Book details ----------

export function openBookDetails(id) {
  const book = state.books.get(id);
  if (!book) return;
  const root = state.roots.get(book.rootId);

  const categoryField = categorySelect({
    value: book.categoryId,
    onChange: async (categoryId) => {
      await state.updateBook(book.id, { categoryId });
      toast(`Category: ${state.categoryName(categoryId) || 'No category'}`);
    },
  });

  const metaRow = (label, value) => (value ? [h('dt', {}, label), h('dd', {}, value)] : []);

  const modal = openModal({
    title: 'Book details',
    className: 'modal-wide',
    body: h('div', { class: 'details' },
      coverElement(book, 'cover details-cover'),
      h('div', { class: 'details-main' },
        h('h3', { class: 'details-title' }, book.title),
        h('div', { class: 'details-authors' }, authorButtons(book)),
        seriesButton(book),
        tagChips(book),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Category'), categoryField),
        h('div', { class: 'details-description' }, book.description || 'No description.'),
        h('dl', { class: 'details-meta' },
          metaRow('Progress', book.status === 'finished' ? 'Finished' : formatPercent(book.progress || 0)),
          metaRow('Last read', book.lastReadAt ? formatDate(book.lastReadAt) : 'Never'),
          metaRow('Added', formatDate(book.addedAt)),
          metaRow('Publisher', book.publisher),
          metaRow('Published', book.published ? book.published.slice(0, 10) : ''),
          metaRow('Language', book.language),
          metaRow('File', `${root?.name || '?'}/${book.path}`),
          metaRow('Size', formatBytes(book.fileSize)),
          book.missing ? metaRow('Status', h('span', { class: 'text-warning' }, 'File not found. Rescan its folder.')) : []))),
    actions: [
      {
        label: 'Remove', icon: 'trash', variant: 'danger', align: 'start',
        onClick: async (close) => {
          if (await confirmRemoveBooks([book.id])) close();
        },
      },
      {
        label: book.status === 'finished' ? 'Mark unread' : 'Mark finished',
        onClick: async (close) => {
          await setStatus([book.id], book.status === 'finished' ? 'unread' : 'finished');
          close();
        },
      },
      {
        label: 'Read', icon: 'bookOpen', variant: 'primary',
        onClick: (close) => {
          close();
          handlers.onOpenBook(book.id);
        },
      },
    ],
  });
  // Author / series / tag buttons filter the library.
  modal.dialog.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.dataset.action === 'reveal-cover') {
      revealCover(book.id);
      return;
    }
    modal.close();
    view.shelf = 'all';
    setFilter(target.dataset.action, target.dataset.value);
  });
}

// ---------- Drawer (mobile sidebar) ----------

function openDrawer() {
  document.body.classList.add('drawer-open');
}

function closeDrawer() {
  document.body.classList.remove('drawer-open');
}

// ---------- Events ----------

function handleListClick(event) {
  const item = event.target.closest('[data-id]');
  if (!item) return;
  const actionTarget = event.target.closest('[data-action]');
  const { id } = item.dataset;

  if (item.dataset.longPressed) {
    delete item.dataset.longPressed;
    return;
  }
  // Revealing a cover works in selection mode too, without toggling the selection.
  if (actionTarget?.dataset.action === 'reveal-cover') {
    revealCover(id);
    return;
  }
  if (actionTarget && !view.selecting) {
    const { action, value } = actionTarget.dataset;
    if (action === 'info') openBookDetails(id);
    else setFilter(action, value);
    return;
  }
  if (view.selecting) toggleSelected(id);
  else handlers.onOpenBook(id);
}

function setupLongPress() {
  let timer = null;
  let startPoint = null;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  els.list.addEventListener('pointerdown', (event) => {
    const item = event.target.closest('[data-id]');
    if (!item || event.button !== 0) return;
    startPoint = { x: event.clientX, y: event.clientY };
    timer = setTimeout(() => {
      item.dataset.longPressed = '1';
      if (!view.selecting) {
        view.selecting = true;
        view.selected.clear();
        view.selected.add(item.dataset.id);
        render();
      } else {
        toggleSelected(item.dataset.id);
      }
      navigator.vibrate?.(20);
    }, LONG_PRESS_MS);
  });
  els.list.addEventListener('pointermove', (event) => {
    if (timer && startPoint && Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y) > 10) cancel();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => els.list.addEventListener(type, cancel));
  els.list.addEventListener('contextmenu', (event) => {
    if (event.target.closest('[data-id]') && event.pointerType !== 'mouse') event.preventDefault();
  });
}

export function initLibrary(options) {
  handlers = options;
  els = {
    scroller: document.getElementById('library-scroller'),
    sidebar: document.getElementById('sidebar'),
    filters: document.getElementById('filter-bar'),
    selectionBar: document.getElementById('selection-bar'),
    banner: document.getElementById('backup-banner'),
    list: document.getElementById('book-list'),
    empty: document.getElementById('empty-state'),
    sentinel: document.getElementById('list-sentinel'),
    search: document.getElementById('library-search'),
    viewToggle: document.getElementById('btn-view-toggle'),
  };

  coverObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      coverObserver.unobserve(entry.target);
      loadCover(entry.target);
    });
  }, { root: els.scroller, rootMargin: '400px 0px' });

  pageObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting) && renderedCount < currentList.length) appendPage();
  }, { root: els.scroller, rootMargin: '800px 0px' });
  pageObserver.observe(els.sentinel);

  els.viewToggle.addEventListener('click', () => {
    resetScroll();
    state.setSettings({ libraryView: state.settings.libraryView === 'list' ? 'grid' : 'list' });
  });

  let searchTimer;
  els.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      view.query = els.search.value.trim();
      resetScroll();
      render();
    }, 150);
  });

  document.getElementById('btn-add').addEventListener('click', (event) => openMenu(event.currentTarget, [
    { label: 'Add folder…', icon: 'folder', onClick: () => addFolder() },
    { label: 'Import files…', icon: 'file', onClick: () => importFiles() },
  ]));
  document.getElementById('btn-more').addEventListener('click', (event) => openMenu(event.currentTarget, [
    { label: 'Folders & rescan', icon: 'folder', onClick: () => openFoldersModal() },
    { separator: true },
    { label: 'Dictionary', icon: 'dictionary', onClick: () => openDictionary() },
    { label: 'Vocabulary', icon: 'cards', onClick: () => openVocabulary() },
    { label: 'Reading statistics', icon: 'chart', onClick: () => openReadingStats() },
    { separator: true },
    { label: 'Back up library', icon: 'download', onClick: () => exportBackup() },
    { label: 'Restore from backup', icon: 'upload', onClick: () => restoreBackup() },
    { separator: true },
    { label: 'Settings', icon: 'settings', onClick: () => openSettingsModal() },
  ]));
  document.getElementById('btn-drawer').addEventListener('click', openDrawer);
  document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);

  els.list.addEventListener('click', handleListClick);
  els.list.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.matches('[data-id]')) handleListClick(event);
  });
  setupLongPress();

  const LIBRARY_TOPICS = new Set(['books', 'categories', 'roots', 'backup', 'settings']);
  state.onChange((topic) => {
    if (LIBRARY_TOPICS.has(topic) && !document.getElementById('library-view').hidden) scheduleRender();
  });
  render();
}
