// Opening a book from a link: `index.html#read=<file URL>`, sent by Shelfmaster (the local EPUB
// library manager). The file is downloaded into memory only, never stored.
// If the book is already in the library it opens as that book, so progress and notes are kept.
// Otherwise it opens as a guest: readable, but nothing about it is saved.

import { state } from './state.js';
import { openReader } from './reader.js';
import { readEpubMetadata, computeBookId } from './epub-meta.js';
import { toast } from './ui.js';

const READ_PARAM = 'read';

/** The file URL in a `#read=<url>` hash, or null. Only http(s) URLs are accepted. */
export function readLinkFromHash(hash) {
  const value = new URLSearchParams(String(hash || '').replace(/^#/, '')).get(READ_PARAM);
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** File name from a Content-Disposition header (`filename*=UTF-8''…` or `filename="…"`), or null. */
export function fileNameFromDisposition(header) {
  if (!header) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch { /* fall through to the plain form */ }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}

/**
 * The library book for a downloaded file: same id first, then the only book with the same file
 * name. The name fallback matters because Shelfmaster edits metadata in place, which changes the
 * id (it hashes title, authors and size) until this library is rescanned.
 */
export function findLibraryBook(books, { id, fileName }) {
  const byId = books.find((book) => book.id === id);
  if (byId) return byId;
  if (!fileName) return null;
  const sameName = books.filter((book) => book.fileName === fileName);
  return sameName.length === 1 ? sameName[0] : null;
}

/** An in-memory record for a book that is not in the library. It is never saved. */
function guestRecord(id, meta) {
  return {
    id, title: meta.title, authors: meta.authors, cfi: null, progress: 0, status: 'unread',
  };
}

async function downloadBook(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || `The server answered ${response.status}.`);
  }
  const fileName = fileNameFromDisposition(response.headers.get('Content-Disposition')) || 'book.epub';
  return new File([await response.blob()], fileName, { type: 'application/epub+zip' });
}

async function openFromLink(url, { onClose }) {
  toast('Opening the book…', { duration: 2000 });
  let file;
  try {
    file = await downloadBook(url);
  } catch (error) {
    // fetch() rejects with a TypeError when the server can't be reached at all.
    const reason = error instanceof TypeError ? 'Shelfmaster is not running or not reachable.' : error.message;
    toast(`Could not download the book: ${reason}`, { duration: 8000 });
    return;
  }
  let meta;
  try {
    meta = await readEpubMetadata(file, { withCover: false });
  } catch (error) {
    toast(`This file is not a readable EPUB: ${error.message}`, { duration: 8000 });
    return;
  }
  const id = computeBookId(meta, file.size);
  const libraryBook = findLibraryBook([...state.books.values()], { id, fileName: file.name });
  if (libraryBook) {
    await openReader(libraryBook, file, { onClose });
    return;
  }
  await openReader(guestRecord(id, meta), file, { onClose, isGuest: true });
  toast('This book is not in your library, so progress, highlights and bookmarks are not saved.', { duration: 8000 });
}

/** Opens the book named in the current URL hash, if any, and removes the link from the address bar. */
export function openLinkedBook({ onClose }) {
  const url = readLinkFromHash(window.location.hash);
  if (!url) return;
  // The link works only once (Shelfmaster's token is single-use), so a reload must not retry it.
  history.replaceState(history.state, '', window.location.pathname + window.location.search);
  openFromLink(url, { onClose }).catch((error) => {
    console.error(error);
    toast(`Could not open the book: ${error.message}`);
  });
}
