// Reader annotations UI: selection toolbar (highlight, underline, note, copy, search),
// editing existing marks, bookmarks, the Bookmarks / Highlights & notes lists, and export.

import {
  h, confirmDialog, promptDialog, toast, downloadBlob, setChildren,
} from './ui.js';
import { icon } from './icons.js';
import { HIGHLIGHT_COLORS } from './reader-style.js';
import {
  listAnnotations, addAnnotation, updateAnnotation, deleteAnnotation, isMark, bookmarkOnPage, annotationsToMarkdown,
} from './annotations.js';
import { formatDate, formatPercent, formatNumber } from './format.js';
import { sentenceAround } from './book-text.js';
import { openDictionary } from './dictionary-view.js';
import { supportsSpeech } from './tts.js';
import { startReadAloud } from './reader-tts.js';

const DEFAULT_HIGHLIGHT = 'yellow';
const DEFAULT_UNDERLINE = 'blue';
const SNIPPET_LENGTH = 160;

let items = []; // annotations of the open book
let popover = null;
let pendingSelection = null; // { cfiRange, text, contents }
let tapSuppressed = false;
let bookmarkButton = null;
let listColorFilter = null;

const colorValue = (id) => (HIGHLIGHT_COLORS.find((color) => color.id === id) || HIGHLIGHT_COLORS[0]).value;
const compareCfi = (a, b) => new window.ePub.CFI().compare(a, b);
const bookmarks = () => items.filter((item) => item.type === 'bookmark');

// ---------- Marks on the page ----------

function markStyles(annotation) {
  const color = colorValue(annotation.color);
  return annotation.type === 'underline'
    ? { stroke: color, 'stroke-opacity': '1', 'stroke-width': '2' }
    : { fill: color, 'fill-opacity': '0.38' };
}

function addMark(api, annotation) {
  api.session.rendition.annotations.add(annotation.type, annotation.cfi, { id: annotation.id }, (event) => {
    tapSuppressed = true;
    openMarkEditor(api, annotation.id, event);
  }, `wr-${annotation.type}`, markStyles(annotation)); // epub.js accepts a single class token only
}

function removeMark(api, annotation) {
  api.session.rendition.annotations.remove(annotation.cfi, annotation.type);
}

// Called for every new rendition (open, layout change).
export async function attach(api) {
  const { rendition, record } = api.session;
  items = await listAnnotations(record.id);
  items.filter(isMark).forEach((annotation) => addMark(api, annotation));
  rendition.on('selected', (cfiRange, contents) => showSelectionToolbar(api, cfiRange, contents));
  rendition.on('relocated', hidePopover);
}

export function detach() {
  hidePopover();
  items = [];
  listColorFilter = null;
}

// Lets the reader skip page turns when the tap closed a popover or hit a mark.
export function consumeTap() {
  if (tapSuppressed) {
    // This tap opened a mark's popover: keep it open.
    tapSuppressed = false;
    return true;
  }
  if (popover) {
    hidePopover();
    return true;
  }
  return false;
}

// ---------- Floating popover ----------

function hidePopover() {
  popover?.remove();
  popover = null;
}

function showPopover(api, content, anchor) {
  hidePopover();
  popover = h('div', { class: 'reader-popover', role: 'toolbar' }, content);
  popover.addEventListener('click', (event) => event.stopPropagation());
  api.root.append(popover);
  const width = popover.offsetWidth;
  const height = popover.offsetHeight;
  const left = Math.min(Math.max(8, anchor.x - width / 2), window.innerWidth - width - 8);
  const top = anchor.top - height - 10 > 8 ? anchor.top - height - 10 : Math.min(anchor.bottom + 10, window.innerHeight - height - 8);
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}

const screenCenter = () => ({ x: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2 });
const rectAnchor = (rect, offsetX = 0, offsetY = 0) => ({
  x: offsetX + rect.left + rect.width / 2, top: offsetY + rect.top, bottom: offsetY + rect.bottom,
});

function selectionAnchor(api, cfiRange, contents) {
  try {
    const rect = api.session.rendition.getRange(cfiRange).getBoundingClientRect();
    const frame = contents.window.frameElement.getBoundingClientRect();
    return rectAnchor(rect, frame.left, frame.top);
  } catch {
    return screenCenter();
  }
}

const colorDots = (selectedId, onPick) => HIGHLIGHT_COLORS.map((color) => h('button', {
  class: `color-dot ${color.id === selectedId ? 'active' : ''}`,
  type: 'button',
  title: color.name,
  'aria-label': `${color.name} highlight`,
  style: `--dot:${color.value}`,
  onclick: () => onPick(color.id),
}));

const toolButton = (iconName, label, onClick) => h('button', {
  class: 'popover-btn', type: 'button', title: label, 'aria-label': label, onclick: onClick,
}, icon(iconName, 18), h('span', {}, label));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied.');
  } catch {
    toast('Copying is not allowed here.');
  }
}

function defineSelection(api) {
  const { cfiRange, text } = pendingSelection;
  const range = api.session.rendition.getRange(cfiRange);
  const sentence = range ? sentenceAround(range).slice(0, 300) : '';
  const { id, title } = api.session.record;
  clearSelection();
  openDictionary({ query: text.split(/\s+/).slice(0, 4).join(' '), sentence, book: { id, title } });
}

function readFromSelection(api) {
  const range = api.session.rendition.getRange(pendingSelection.cfiRange);
  clearSelection();
  startReadAloud(api, { from: range });
}

// ---------- New selection ----------

function clearSelection() {
  pendingSelection?.contents?.window.getSelection()?.removeAllRanges();
  pendingSelection = null;
  hidePopover();
}

function showSelectionToolbar(api, cfiRange, contents) {
  const text = api.session.rendition.getRange(cfiRange)?.toString().trim();
  if (!text) return;
  pendingSelection = { cfiRange, text, contents };
  showPopover(api, [
    h('div', { class: 'popover-row' }, colorDots(null, (colorId) => createMark(api, 'highlight', colorId))),
    h('div', { class: 'popover-row' },
      toolButton('dictionary', 'Define', () => defineSelection(api)),
      toolButton('underline', 'Underline', () => createMark(api, 'underline', DEFAULT_UNDERLINE)),
      toolButton('note', 'Note', () => createNote(api)),
      toolButton('copy', 'Copy', () => {
        copyText(text);
        clearSelection();
      }),
      toolButton('search', 'Search', () => {
        clearSelection();
        api.openSearch(text);
      }),
      supportsSpeech ? toolButton('volume', 'Read', () => readFromSelection(api)) : null),
  ], selectionAnchor(api, cfiRange, contents));
}

/** Guest books (opened from a link, not in the library) can't keep marks; says so when true. */
function isGuestBook(api) {
  if (!api.session?.isGuest) return false;
  clearSelection();
  toast('Add this book to your library to keep highlights and bookmarks.');
  return true;
}

async function createMark(api, type, color, note = '') {
  if (!pendingSelection) return null;
  if (isGuestBook(api)) return null;
  const { cfiRange, text } = pendingSelection;
  const location = api.session.lastLocation;
  clearSelection();
  const annotation = await addAnnotation({
    bookId: api.session.record.id,
    type,
    cfi: cfiRange,
    text,
    color,
    note,
    chapter: api.chapterLabel(location?.start.href),
    position: api.positionOf(location?.start.cfi),
  });
  items.push(annotation);
  addMark(api, annotation);
  api.refreshPanels();
  return annotation;
}

async function createNote(api) {
  const selection = pendingSelection;
  hidePopover();
  const note = await promptDialog({
    title: 'Add note', label: `“${selection.text.slice(0, 120)}${selection.text.length > 120 ? '…' : ''}”`, multiline: true, confirmLabel: 'Save note',
  });
  pendingSelection = selection;
  if (note == null) {
    clearSelection();
    return;
  }
  await createMark(api, 'highlight', DEFAULT_HIGHLIGHT, note);
}

// ---------- Editing existing annotations ----------

async function replaceAnnotation(api, annotation, patch) {
  if (isMark(annotation)) removeMark(api, annotation);
  const updated = await updateAnnotation(annotation, patch);
  items = items.map((item) => (item.id === updated.id ? updated : item));
  if (isMark(updated)) addMark(api, updated);
  api.refreshPanels();
  return updated;
}

async function editNote(api, annotation) {
  const note = await promptDialog({
    title: annotation.note ? 'Edit note' : 'Add note',
    label: annotation.text ? `“${annotation.text.slice(0, 120)}${annotation.text.length > 120 ? '…' : ''}”` : '',
    value: annotation.note || '',
    multiline: true,
    confirmLabel: 'Save note',
  });
  if (note != null) await replaceAnnotation(api, annotation, { note });
}

// The only place annotations get deleted.
async function confirmDelete(api, annotation) {
  const what = { bookmark: 'bookmark', underline: 'underline', highlight: annotation.note ? 'highlight and its note' : 'highlight' }[annotation.type];
  const confirmed = await confirmDialog({ title: `Delete ${what}`, message: `Delete this ${what}? This cannot be undone.` });
  if (!confirmed) return;
  if (isMark(annotation)) removeMark(api, annotation);
  await deleteAnnotation(annotation.id);
  items = items.filter((item) => item.id !== annotation.id);
  updateBookmarkButton(api);
  api.refreshPanels();
}

function openMarkEditor(api, id, event) {
  const annotation = items.find((item) => item.id === id);
  if (!annotation) return;
  // The mark's SVG group lives in the page, so its rect is already in screen coordinates.
  const anchor = event?.target?.getBoundingClientRect ? rectAnchor(event.target.getBoundingClientRect()) : screenCenter();
  const run = (fn) => () => {
    hidePopover();
    fn();
  };
  showPopover(api, [
    h('div', { class: 'popover-row' }, colorDots(annotation.color, (color) => {
      hidePopover();
      replaceAnnotation(api, annotation, { color });
    })),
    annotation.note ? h('div', { class: 'popover-note' }, annotation.note) : null,
    h('div', { class: 'popover-row' },
      annotation.type === 'highlight'
        ? toolButton('underline', 'Underline', run(() => replaceAnnotation(api, annotation, { type: 'underline' })))
        : toolButton('highlighter', 'Highlight', run(() => replaceAnnotation(api, annotation, { type: 'highlight' }))),
      toolButton('note', annotation.note ? 'Edit note' : 'Note', run(() => editNote(api, annotation))),
      toolButton('copy', 'Copy', run(() => copyText(annotation.text))),
      toolButton('trash', 'Delete', run(() => confirmDelete(api, annotation)))),
  ], anchor);
}

// ---------- Bookmarks ----------

function currentBookmark(api) {
  const location = api.session?.lastLocation;
  if (!location) return null;
  return bookmarkOnPage(bookmarks(), location.start.cfi, location.end.cfi, compareCfi);
}

function pageSnippet(api) {
  try {
    const { rendition, lastLocation } = api.session;
    const range = rendition.getRange(lastLocation.start.cfi);
    const end = rendition.getRange(lastLocation.end.cfi);
    if (range && end && range.startContainer.ownerDocument === end.startContainer.ownerDocument) {
      range.setEnd(end.startContainer, end.startOffset);
    }
    // Range.toString() glues paragraphs together; add a space after each block first.
    const fragment = range.cloneContents();
    fragment.querySelectorAll('p, div, li, blockquote, br, h1, h2, h3, h4, h5, h6').forEach((block) => block.after(' '));
    return fragment.textContent.replace(/\s+/g, ' ').trim().slice(0, SNIPPET_LENGTH);
  } catch {
    return '';
  }
}

export function updateBookmarkButton(api, button = bookmarkButton) {
  bookmarkButton = button;
  if (!button) return;
  const active = Boolean(currentBookmark(api));
  button.classList.toggle('active', active);
  button.replaceChildren(icon(active ? 'bookmarkFilled' : 'bookmark'));
  button.setAttribute('aria-label', active ? 'Remove bookmark' : 'Bookmark this page');
  button.title = button.getAttribute('aria-label');
}

export async function toggleBookmark(api) {
  const location = api.session?.lastLocation;
  if (!location) return;
  if (isGuestBook(api)) return;
  const existing = currentBookmark(api);
  if (existing) {
    await deleteAnnotation(existing.id);
    items = items.filter((item) => item.id !== existing.id);
    toast('Bookmark removed.');
  } else {
    items.push(await addAnnotation({
      bookId: api.session.record.id,
      type: 'bookmark',
      cfi: location.start.cfi,
      text: pageSnippet(api),
      chapter: api.chapterLabel(location.start.href),
      position: api.positionOf(location.start.cfi),
    }));
    toast('Page bookmarked.');
  }
  updateBookmarkButton(api);
  api.refreshPanels();
}

// ---------- Lists (navigator panel tabs) ----------

function annotationRow(api, annotation) {
  const meta = [annotation.chapter, annotation.position != null ? formatPercent(annotation.position, 1) : null, formatDate(annotation.createdAt)]
    .filter(Boolean).join(' · ');
  return h('div', { class: `annotation-row type-${annotation.type}`, style: `--mark:${colorValue(annotation.color)}` },
    h('button', {
      class: 'annotation-main',
      type: 'button',
      onclick: () => {
        api.closePanels();
        api.display(annotation.cfi);
      },
    },
    h('span', { class: 'annotation-text' }, annotation.text || (annotation.type === 'bookmark' ? 'Bookmark' : '')),
    annotation.note ? h('span', { class: 'annotation-note' }, icon('note', 14), annotation.note) : null,
    h('span', { class: 'annotation-meta' }, meta)),
    h('div', { class: 'annotation-actions' },
      annotation.type !== 'bookmark' ? h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'Edit note', title: 'Edit note', onclick: () => editNote(api, annotation),
      }, icon('note', 18)) : null,
      h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'Delete', title: 'Delete', onclick: () => confirmDelete(api, annotation),
      }, icon('trash', 18))));
}

/** kind: 'bookmarks' | 'marks' */
export function renderAnnotationList(api, kind) {
  const isBookmarks = kind === 'bookmarks';
  const all = items.filter((item) => (isBookmarks ? item.type === 'bookmark' : isMark(item)));
  const shown = !isBookmarks && listColorFilter ? all.filter((item) => item.color === listColorFilter) : all;
  const container = h('div', { class: 'annotation-list' });

  const header = h('div', { class: 'annotation-header' },
    h('span', { class: 'muted' }, `${formatNumber(shown.length)} ${isBookmarks ? 'bookmarks' : 'highlights & notes'}`),
    !isBookmarks && items.length ? h('button', { class: 'btn small', type: 'button', onclick: () => exportNotes(api) }, icon('download', 16), 'Export') : null);

  const filters = !isBookmarks && all.length ? h('div', { class: 'color-filter' },
    h('button', {
      class: `chip ${listColorFilter ? '' : 'active'}`,
      type: 'button',
      onclick: () => {
        listColorFilter = null;
        api.refreshPanels();
      },
    }, 'All'),
    colorDots(listColorFilter, (colorId) => {
      listColorFilter = listColorFilter === colorId ? null : colorId;
      api.refreshPanels();
    })) : null;

  const empty = isBookmarks
    ? 'No bookmarks yet. Tap the bookmark icon at the top to bookmark a page.'
    : 'No highlights yet. Select text in the book to highlight, underline, or add a note.';

  setChildren(container, header, filters, shown.length
    ? shown.map((annotation) => annotationRow(api, annotation))
    : h('p', { class: 'hint empty-list' }, all.length ? 'No highlights in this color.' : empty));
  return container;
}

// ---------- Export ----------

export function exportNotes(api) {
  if (!items.length) {
    toast('No highlights, notes, or bookmarks yet.');
    return;
  }
  const { record } = api.session;
  const markdown = annotationsToMarkdown(record, items);
  downloadBlob(new Blob([markdown], { type: 'text/markdown' }), `${record.title.replace(/[\\/:*?"<>|]+/g, '_')} - notes.md`);
}
