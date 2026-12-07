// App bootstrap: loads state, wires library ↔ reader, registers the service worker.

import { state } from './state.js';
import { initLibrary, render as renderLibrary } from './library.js';
import { openReader, closeReader, isReaderOpen } from './reader.js';
import { getBookFile } from './sources.js';
import { resolveAccessError } from './folders.js';
import { toast } from './ui.js';
import { hydrateIcons } from './icons.js';
import { openLinkedBook } from './open-link.js';

const MAX_ACCESS_ATTEMPTS = 3;
let opening = false;

async function openBook(id) {
  if (opening) return;
  opening = true;
  try {
    for (let attempt = 0; attempt < MAX_ACCESS_ATTEMPTS; attempt += 1) {
      const book = state.books.get(id);
      if (!book) return;
      try {
        const file = await getBookFile(book);
        if (book.missing) await state.updateBook(id, { missing: false });
        await openReader(state.books.get(id), file, { onClose: renderLibrary });
        return;
      } catch (error) {
        const result = await resolveAccessError(error, book);
        if (result instanceof File) {
          await openReader(state.books.get(id), result, { onClose: renderLibrary });
          return;
        }
        if (result !== 'retry') return;
      }
    }
  } catch (error) {
    console.error(error);
    toast(`Could not open the book: ${error.message}`);
  } finally {
    opening = false;
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then((registration) => {
    const promptUpdate = (worker) => {
      toast('A new version is available.', {
        duration: 0,
        action: { label: 'Update', onClick: () => worker.postMessage('skip-waiting') },
      });
    };
    if (registration.waiting && navigator.serviceWorker.controller) promptUpdate(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(worker);
      });
    });
  }).catch((error) => console.warn('Service worker registration failed', error));
}

async function start() {
  try {
    await state.load();
  } catch (error) {
    document.getElementById('book-list').textContent = `Could not open the library database: ${error.message}`;
    return;
  }
  hydrateIcons();
  initLibrary({ onOpenBook: openBook });

  window.addEventListener('popstate', () => {
    if (isReaderOpen()) closeReader({ fromHistory: true });
  });
  // Opening the app on a stale reader history entry: drop it.
  if (history.state?.reader) history.replaceState(null, '');

  registerServiceWorker();

  // Shelfmaster opens books with `#shelfmaster=<id>` (or the older `#read=<file URL>`), also in an already open tab.
  openLinkedBook({ onClose: renderLibrary });
  window.addEventListener('hashchange', () => openLinkedBook({ onClose: renderLibrary }));
}

start();
