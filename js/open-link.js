// Opening a book from a link sent by Shelfmaster (the local EPUB library manager):
// - `#shelfmaster=<book id>`: a lasting link that can be bookmarked or reopened. Each time it
//   opens, Bookshelf asks Shelfmaster (with the browser's Shelfmaster login) for a fresh
//   single-use download link.
// - `#read=<file URL>`: the older one-time link, already holding the single-use download link.
// The file is downloaded into memory only, never stored.
// If the book is already in the library it opens as that book, so progress and notes are kept.
// Otherwise it opens as a guest: readable, but nothing about it is saved.

import { state } from './state.js';
import { openReader } from './reader.js';
import { readEpubMetadata, computeBookId } from './epub-meta.js';
import { toast } from './ui.js';

const READ_PARAM = 'read';
const SHELFMASTER_PARAM = 'shelfmaster';

/** Shelfmaster's local web app (fixed port 4005), where the user logs in. */
export const SHELFMASTER_URL = 'http://localhost:4005';
/**
 * Shelfmaster's server (fixed port 4010), called directly: the web app's dev proxy answers
 * cross-origin preflights itself without allowing the login cookie. The cookie still comes along,
 * because cookies are shared by every port of localhost.
 */
const SHELFMASTER_API_URL = 'http://localhost:4010';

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

/** The Shelfmaster book id in a `#shelfmaster=<id>` hash, or null. Only positive whole numbers. */
export function shelfmasterBookIdFromHash(hash) {
  const value = new URLSearchParams(String(hash || '').replace(/^#/, '')).get(SHELFMASTER_PARAM);
  return value && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null;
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

/** Thrown when Shelfmaster answers 401: the browser has no valid Shelfmaster login. */
class NotLoggedInError extends Error {}

/** Asks Shelfmaster for a single-use download URL of one book, using the browser's login cookie. */
async function shelfmasterFileUrl(bookId) {
  const response = await fetch(`${SHELFMASTER_API_URL}/api/books/${bookId}/read-link`, {
    method: 'POST', credentials: 'include', cache: 'no-store',
  });
  if (response.status === 401) throw new NotLoggedInError('Log in to Shelfmaster first, then reload this page.');
  if (response.status === 404) throw new Error('This book is no longer in Shelfmaster.');
  if (!response.ok) throw new Error(`Shelfmaster answered ${response.status}.`);
  const { token } = await response.json();
  return `${SHELFMASTER_API_URL}/api/reader-file/${token}`;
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

function showDownloadError(error) {
  if (error instanceof NotLoggedInError) {
    toast(`Could not download the book: ${error.message}`, {
      duration: 15000,
      action: { label: 'Open Shelfmaster', onClick: () => window.open(SHELFMASTER_URL, '_blank') },
    });
    return;
  }
  // fetch() rejects with a TypeError when the server can't be reached at all.
  const reason = error instanceof TypeError ? 'Shelfmaster is not running or not reachable.' : error.message;
  toast(`Could not download the book: ${reason}`, { duration: 8000 });
}

/** `getFileUrl` gives the download URL; it is a function because a lasting link must ask for one first. */
async function openFromLink(getFileUrl, { onClose }) {
  toast('Opening the book…', { duration: 2000 });
  let file;
  try {
    file = await downloadBook(await getFileUrl());
  } catch (error) {
    showDownloadError(error);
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

function removeHashFromAddressBar() {
  history.replaceState(history.state, '', window.location.pathname + window.location.search);
}

/** Opens the book named in the current URL hash, if any. */
export function openLinkedBook({ onClose }) {
  const hash = window.location.hash;
  const fileUrl = readLinkFromHash(hash);
  const shelfmasterBookId = shelfmasterBookIdFromHash(hash);
  let opening;
  if (fileUrl) {
    // The link works only once (Shelfmaster's token is single-use), so a reload must not retry it.
    removeHashFromAddressBar();
    opening = openFromLink(() => fileUrl, { onClose });
  } else if (shelfmasterBookId !== null) {
    // Kept in the address bar while reading, so a reload or bookmark opens the book again.
    // Removed on close, so a reload after that shows the library.
    const closeAndForget = () => {
      removeHashFromAddressBar();
      onClose?.();
    };
    opening = openFromLink(() => shelfmasterFileUrl(shelfmasterBookId), { onClose: closeAndForget });
  } else {
    return;
  }
  opening.catch((error) => {
    console.error(error);
    toast(`Could not open the book: ${error.message}`);
  });
}
