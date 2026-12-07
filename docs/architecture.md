# Architecture

## Modules (`js/`)
| File | Responsibility |
|---|---|
| `app.js` | Bootstrap, opening books (with access recovery), service worker registration and update prompt |
| `state.js` | In-memory library state (books, categories, roots, settings) plus change events. All writes go through here. |
| `db.js` | IndexedDB wrapper |
| `zip.js` | Random-access ZIP reader (`File.slice` + `DecompressionStream`). It reads only the entries it needs. |
| `epub-meta.js` | EPUB metadata and cover thumbnail extraction, plus the stable book ID hash |
| `sources.js` | File access: remembered folder handles (Chromium) or session-picked files (Firefox and others) |
| `scanner.js` | Import and rescan. Matches files to known books and marks missing ones. |
| `folders.js` | Folders modal, add / import / rescan / relocate / remove, and the "can't open book" recovery dialog |
| `library.js` | Library UI: shelves, categories, filters, search, sort, grid/list, selection, details |
| `open-link.js` | Opens a book from a Shelfmaster link (`#shelfmaster=<id>` or the older `#read=<file URL>`): downloads it into memory, matches it to a library book, or opens it as a guest |
| `reader.js` | epub.js reader shell: rendition, top/bottom bars, panels, TOC, tap/swipe/keys, progress saving. Exposes `api` to the reader feature modules. |
| `reader-style.js` | **Pure.** Reader defaults, built-in themes, fonts, highlight colors, the CSS injected into book pages, and the reader surface CSS variables |
| `reader-settings.js` | Display panel (Text / Colors / Layout / Controls tabs) |
| `themes.js` | Built-in and saved themes (snapshot / apply / delete, with background-image clean-up) |
| `assets.js` | Uploaded fonts and background images (store `assets`), validation, object URLs, backup encoding |
| `annotations.js` | Highlights, underlines, notes, bookmarks: validation, storage, Markdown export (pure parts unit-tested) |
| `reader-annotations.js` | Marks on the page, selection and mark popovers, bookmark toggle, bookmark / highlight lists |
| `replace-rules.js` | **Pure engine** for find → replace rules (plain / whole word / regex, per book or global) plus rule storage |
| `replace-panel.js` | Text replacement modal and rule editor |
| `reader-search.js` | Full-book search panel (applies replacement rules, highlights the hit) |
| `reader-device.js` | Keep screen on (Wake Lock), full screen, status-bar clock |
| `categories.js` | Shared category actions and pickers (create, rename, delete, choose, `<select>`) |
| `backup.js` | Export and import (merge / replace) of the library JSON |
| `storage-guard.js` | Persistent storage request and backup-reminder status |
| `settings.js` | Settings modal |
| `morphology.js` | **Pure.** Cleans a picked word and lists base-form candidates ("studies" → "study") |
| `dictionary.js` | Offline WordNet lookup: shard loading (own Cache Storage cache), `findEntries`, download / delete all |
| `dictionary-view.js` | Dictionary window (search, senses, synonyms as links, pronounce, save to vocabulary) |
| `vocabulary.js` | Saved words (store `vocabulary`): CSV, flashcard order, review results |
| `vocabulary-view.js` | Vocabulary window: word list (search, export, delete) and flashcards |
| `tts.js` | Web Speech wrapper: sentence splitting (pure), voices, `speak` / `stopSpeaking` |
| `book-text.js` | Sentences of a book page as DOM ranges (Read aloud, dictionary example sentence) |
| `reader-tts.js` | Read aloud: sentence loop, highlight (`::highlight(wr-tts)`), page turning, speed, sleep timer |
| `reader-autoturn.js` | Auto page turn (page mode) and auto scroll (scroll mode) |
| `reader-floating.js` | Shared parts of the reader's floating toolbar |
| `reader-tap-zones.js` | 3×3 tap zone grid: actions, defaults from the older `tapMode`, zone lookup (pure) |
| `reader-page-turn.js` | Page turn animation (slide / fade) played on the stage after a real page change |
| `reading-stats.js` | Reading time / pages per day and book (store `readingDays`): pure totals, streak, and the tracker used by the reader |
| `stats-view.js` | Reading statistics window (stat cards, goal rings, 14-day SVG chart with the daily goal, most read books) |
| `colors.js` | **Pure.** Accent palette ids, fixed shelf / part-of-speech colors, `colorForName`, `toneStyle` |
| `ui.js`, `icons.js`, `format.js` | Shared UI parts, icons, and number/date formatting (`id-ID` numbers, local `dayKey`, durations) |

## IndexedDB `web-reader` (v3)
| Store | Key | Content |
|---|---|---|
| `books` | `id` | Metadata, `rootId` + `path`, `fileName` + `fileSize`, `categoryId`, `cfi`, `progress`, `status`, `finishedAt` (set when first finished; missing on books finished before phase 4), `missing` |
| `covers` | `id` | Small WebP thumbnail Blob (max 160×240) |
| `roots` | `id` | Library folder: `name`, `mode` (`handle` / `folder` / `files`), `handle` (Chromium only), `categoryFromFolders` (optional, missing = off) |
| `categories` | `id` | `name`, `builtin` (`fav` = Favorites) |
| `annotations` | `id` (index `bookId`) | `type` (`highlight` / `underline` / `bookmark`), `cfi`, `text`, `color`, `note`, `chapter`, `position`, timestamps |
| `assets` | `id` | Uploaded font or background image: `kind` (`font` / `image`), `name`, `type`, `blob` |
| `vocabulary` | `id` (= lowercase word) | v3. `word`, `pos`, `definition`, `sentence`, `bookId`, `bookTitle`, `addedAt`, `reviewedAt`, `reviewCount`, `known` |
| `readingDays` | `id` (= `date|bookId`) | v3. `date` (local `YYYY-MM-DD`), `bookId`, `ms`, `pages` |
| `locations` | `id` | epub.js location cache per opened book (used for progress %) |
| `kv` | `key` | `settings` (incl. `reader`, `customThemes`, `replaceRules`, `dailyGoalMinutes`, `yearlyBookGoal`), `lastBackupAt`, `lastChangeAt`, `backupSnoozeUntil` |

## Backup file (format 3)
- JSON with `app: "web-reader"`, `format`, `books`, `categories`, `roots` (without folder handles), `annotations`, `assets` (base64 data URLs), `vocabulary`, `readingDays`, `settings`.
- Format 1 and 2 files still restore (missing lists count as empty). Newer formats are refused with an "update the app" message.
- Merge: categories match by id or name; the newer `lastReadAt` wins progress (with `status` and `finishedAt`); existing roots, notes and assets are kept; a word reviewed more recently in the backup wins; for the same day and book the longer reading time wins (never added, so restoring twice doesn't double it).

## Offline dictionary
- Built from Open English WordNet 2025 (CC BY 4.0) by `tools/build_dictionary.py` into `data/dict/<first two letters>.json` (528 files, about 23 MB) plus `meta.json`. The raw download stays in `tools/.cache/` (ignored).
- Record: `{ p: IPA, s: [[pos, definition, examples, synonyms, antonyms]], f: [base words of an irregular form] }`.
- Files load on first lookup and stay in the Cache Storage cache `web-reader-dict-2025` (not the app cache: the service worker skips `/data/dict/`). Settings › Dictionary downloads all files for offline use or deletes them. At most 24 parsed files stay in memory.

## Reader rendering notes
- Book pages are transparent; the reader container paints the color / background image, so themes and images work for every book.
- `.reader-stage` uses `color-scheme: light` to match the book iframe; otherwise Chrome paints an opaque white canvas behind it in dark mode.
- epub.js may land one spread early when jumping into a section that is not loaded yet. `displayAt()` in `reader.js` displays CFI targets twice.
- epub.js accepts one class token per annotation (`wr-highlight`, `wr-underline`, `wr-search-hit`).
- Replacement rules run in the content hook (text nodes only) before the CSS is injected, and in search.
- Read aloud speaks one sentence at a time (long utterances get cut off on some browsers) and remembers the last spoken sentence by section and index, so scroll mode never repeats or skips one.
- Tap zones apply in page mode only; `reader.tapZones` is `null` until edited, and then the grid comes from the older `tapMode`, so existing setups behave the same.
- Page turns go through `turn()` in `reader.js`, which compares `currentLocation()` before and after and animates only a real move (no animation at the first or last page, none for jumps from the contents or slider).
- Reading time counts the gaps between reader activity (page turns, taps, keys), each capped at 5 minutes; time with the app in the background doesn't count.

## Opening books from Shelfmaster
- Shelfmaster (local EPUB manager, client 4005 / server 4010) has a **Read** button that opens `http://localhost:4008/#shelfmaster=<book id>` in a tab named per book. This link lasts: it can be bookmarked or reopened without Shelfmaster's UI, and it uses this origin's reader settings like any other book.
- Each time such a link opens, Bookshelf calls the server directly, `POST http://localhost:4010/api/books/<id>/read-link` with `credentials: 'include'` (the browser's Shelfmaster login cookie; the server allows credentialed CORS from `http://localhost:4008` on that route only) and gets a single-use token that expires after 2 minutes. It then downloads `http://localhost:4010/api/reader-file/<token>`. (Not through the web app on 4005: its Vite proxy answers preflights itself without allowing credentials. The login cookie still comes along, since cookies are shared by every port of localhost.) No login → a toast with an **Open Shelfmaster** button; Shelfmaster not running or the book gone → an error toast.
- The `#shelfmaster=` hash stays in the address bar while reading (a reload reopens the book) and is removed when the reader closes.
- The older `#read=<file URL>` link (the URL already holds the token) still opens; it is removed from the address bar right away because it works once.
- Settings and the library live per origin: `localhost:4008`, `127.0.0.1:4008` and the GitHub Pages copy are separate. Move them with a backup export and merge import.
- The file is fetched into memory only, never stored. It opens as the library book with the same id, else the only book with the same file name (Shelfmaster edits metadata in place, which changes the id until a rescan).
- No match: a guest session (`openReader(..., { isGuest: true })`). Progress saves find no record, and reading time, the location cache, highlights and bookmarks are skipped.

## Tests
- `tests/index.html` runs every `tests/*.test.js` suite against a separate database (`web-reader-test`), resetting it before each test.
- Each suite has positive and negative cases. Results are written to `docs/test-results.md`.

## Book identity and moved files
- `id = hash(identifier | title | authors | fileSize)`.
- When rescanning, a file is matched in this order:
  1. Same root and path with the same size.
  2. Same file name and size anywhere in the library.
  3. Same `id` (parsed from metadata).
- Books of the scanned root that were not found get `missing: true`. Nothing is deleted.
- A copy of a book already added earlier in the same scan (same `id`) counts as a duplicate.
- Categories from subfolders (`root.categoryFromFolders`, chosen in the Add folder dialog or the folder's menu): a **new** book in a subfolder goes to the category named after the full subfolder path (`Fiction/Fantasy`), matched by name with case ignored (so a `Favorites` subfolder goes to the built-in Favorites) and created when missing. Books directly in the folder get the category picked in the dialog (none). Known books keep their category, even when their file moved to another subfolder, so categories picked by hand are never overwritten. Turning it on for an existing folder (`applyFolderCategories`) only sorts books that have no category yet. Book files are never moved.
- Speed: opening files and reading metadata and covers runs 4 books ahead (`preparedInOrder`), but matching and saving still happen one book at a time in folder order. Results are the same as a one-by-one scan, and Stop discards read-ahead work that was not saved yet.
- The progress dialog shows a time-left estimate (`formatTimeLeft`) once 3 books and 1.5 s have passed.

## Storage budget for about 4,000 books
- Metadata is roughly 1–3 KB per book. Thumbnails are roughly 5–8 KB each.
- In total that is about 30–45 MB. Book files are never copied.
- Uploaded fonts and background images are limited to 8 MB each.
