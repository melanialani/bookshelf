# Bookshelf (web-reader) — project rules

**Real website, not a Figma prototype.** An offline EPUB reader PWA on GitHub Pages, used on Android (Chrome) and PC (Chrome/Edge, Firefox). People's libraries live in their browsers, so a careless change can lose real data.

Details for each area live in `.claude/rules/` (they load when you touch matching files). Architecture: `docs/architecture.md`.

## Stack
- Static site, no build step: plain HTML, CSS, ES modules. No bundler or framework unless asked.
- Vendored `vendor/` epub.js 0.3.93 and JSZip 3.10.1. Never load from a CDN (must work in flight mode).
- Data in IndexedDB (`js/db.js`): metadata, small cover thumbnails, folder handles, relative paths.

## Dev server
- Port **4008**, localhost only: `python -m http.server 4008 --bind 127.0.0.1` (`.claude/launch.json`). Never expose it on the LAN.

## Core rules
1. **Never break saved data.** Don't rename the database, stores, `kv` keys, or backup app id. New fields need defaults; old backups must still restore. → `.claude/rules/data-safety.md`
2. **Book files are read-only.** Never copy them into the browser, never write to them. Text replacement and annotations live in the app's own data.
3. **Test every change yourself** (positive and negative cases, desktop and mobile), write the results, and never weaken a test to get green. → `.claude/rules/testing.md`
4. **No duplicated code.** One purpose = one function. Search `js/` before writing a helper. Pure logic goes in modules without DOM side effects.
5. **Readable code** an ordinary programmer understands on first read: short functions with one job, names that say what things are (no abbreviations), a header comment per module, and comments that explain *why*, not *what*.
6. **Colors only via theme tokens**, in light and dark; accents through the `js/colors.js` palette. → `.claude/rules/styling.md`
7. **Offline first:** bump `VERSION` in `sw.js` and keep `ASSETS` complete when assets change; relative paths only; feature-detect browser APIs. → `.claude/rules/offline-pwa.md`
8. **One module per feature** in `js/`. Shared UI in `js/ui.js`, number/date formatting in `js/format.js`. Reader quirks: `.claude/rules/reader.md`.
9. Update `docs/architecture.md` when the data model or storage strategy changes.
