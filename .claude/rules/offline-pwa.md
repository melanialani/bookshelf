---
paths:
  - "sw.js"
  - "index.html"
  - "manifest.webmanifest"
  - "js/app.js"
  - "js/sources.js"
  - "js/dictionary.js"
---

# Offline / PWA

- Bump `VERSION` in `sw.js` whenever any cached asset is added, renamed, or changed.
- Keep `ASSETS` complete: every file in `js/`, `css/`, `vendor/*.js`, and the icons. A missing file makes `cache.addAll` fail, so the update never installs.
- Relative paths only (`./js/...`). The site is served from `https://<user>.github.io/<repo>/`.
- No CDN or network-only resources. The app must work in flight mode after the first visit.
- Feature-detect every browser API: `showDirectoryPicker` (Chromium only; fallback is the session file input in `js/sources.js`), Wake Lock, Fullscreen, `DecompressionStream`.
- On activate, delete only old app-shell caches (`web-reader-v<number>`). Other caches, like the downloaded dictionary (`web-reader-dict-*`), must survive updates.
- Check after a change: the new cache `web-reader-<VERSION>` holds as many entries as `ASSETS` lists.
