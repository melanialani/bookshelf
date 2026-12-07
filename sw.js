// Offline cache for the app shell. Bump VERSION whenever any asset changes.
const VERSION = 'v11';
const CACHE = `web-reader-${VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/annotations.js',
  './js/app.js',
  './js/assets.js',
  './js/backup.js',
  './js/book-text.js',
  './js/categories.js',
  './js/colors.js',
  './js/db.js',
  './js/dictionary-view.js',
  './js/dictionary.js',
  './js/epub-meta.js',
  './js/folders.js',
  './js/format.js',
  './js/icons.js',
  './js/library.js',
  './js/morphology.js',
  './js/open-link.js',
  './js/reader-annotations.js',
  './js/reader-autoturn.js',
  './js/reader-device.js',
  './js/reader-floating.js',
  './js/reader-page-turn.js',
  './js/reader-search.js',
  './js/reader-settings.js',
  './js/reader-style.js',
  './js/reader-tap-zones.js',
  './js/reader-tts.js',
  './js/reader.js',
  './js/reading-stats.js',
  './js/replace-panel.js',
  './js/replace-rules.js',
  './js/scanner.js',
  './js/settings.js',
  './js/sources.js',
  './js/state.js',
  './js/stats-view.js',
  './js/storage-guard.js',
  './js/themes.js',
  './js/tts.js',
  './js/ui.js',
  './js/vocabulary-view.js',
  './js/vocabulary.js',
  './js/zip.js',
  './vendor/epub.min.js',
  './vendor/jszip.min.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Only old app-shell caches ("web-reader-v2"...). The dictionary cache (web-reader-dict-*) must survive updates.
    const isOldShell = (key) => /^web-reader-v\d+$/.test(key) && key !== CACHE;
    await Promise.all(keys.filter(isOldShell).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

// On localhost (development) always try the network first so edits show up immediately.
const isDev = ['localhost', '127.0.0.1'].includes(self.location.hostname);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Dictionary files have their own cache (js/dictionary.js); keep them out of the app cache.
  if (url.pathname.includes('/data/dict/')) return;

  event.respondWith((async () => {
    if (isDev) {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
        return response;
      } catch {
        return (await caches.match(request, { ignoreSearch: true })) || caches.match('./index.html');
      }
    }
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === 'navigate') return caches.match('./index.html');
      throw error;
    }
  })());
});
