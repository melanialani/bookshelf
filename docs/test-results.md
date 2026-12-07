# Test results

## 2026-12-07 — Tab title no longer shows the book title

Environment: browser pane (Chromium) at `http://127.0.0.1:4008`. A generated EPUB (`makeEpub`) opened as a guest book, so nothing was saved.

### Unit tests
- **152 of 152 passed** (85 positive, 67 negative). `node --check` is clean. No new unit test: the title is set by `reader.js` DOM code, which the unit suite doesn't load; covered by the UI flow below.

| Date | Suite / flow | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | UI | Open a book titled "Secret Novel Title" | positive | Tab title stays "Bookshelf" | "Bookshelf" | PASS |
| 2026-12-07 | UI | Same book, reader header | negative | Title still shown inside the reader | "Secret Novel Title" | PASS |
| 2026-12-07 | UI | Close the reader | positive | Tab title "Bookshelf" | "Bookshelf" | PASS |

### Not tested
- Mobile preset and Firefox: the change only removes two `document.title` writes, with no layout effect.

## 2026-12-07 — Blurred covers with an eye button (`blurCovers` setting)

Environment: browser pane (Chromium) at `http://127.0.0.1:4008`. The pane's `localhost:4008` database stopped answering (`indexedDB.open('web-reader')` hung, even after reopening the pane), so the UI flows ran on the `127.0.0.1` origin, which has its own storage. Pane responsive width (~615 px, dark) and the mobile preset (375×812, light). Three generated EPUBs went in through `scanEntries`: two with a cover, one without.

### Unit tests
- **152 of 152 passed** (85 positive, 67 negative), 2 of them new. `node --check` is clean.

| Date | Suite / flow | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | state | Default and old saved settings (no `blurCovers`) | positive | `blurCovers` is `true`, other saved values kept | same | PASS |
| 2026-12-07 | state | Saved `blurCovers: false` | negative | Stays `false` | same | PASS |
| 2026-12-07 | UI | Library grid with blur on | positive | 2 covers blurred (`blur(14px)`) with eye and "Cover hidden"; placeholder not blurred | same | PASS |
| 2026-12-07 | UI | Click the eye on a grid cover | positive | Only that cover unblurs; book doesn't open | same | PASS |
| 2026-12-07 | UI | Switch to list view, then back to grid | positive | Revealed cover stays clear, other stays blurred; label hidden on the small list cover | same | PASS |
| 2026-12-07 | UI | Book details of a blurred book → eye | positive | Details cover blurred; eye unblurs it, dialog stays open, grid copy unblurs too | same | PASS |
| 2026-12-07 | UI | Reload the page | positive | Revealed covers blurred again | 2 blurred | PASS |
| 2026-12-07 | UI | Select mode → click the eye | negative | Cover unblurs, nothing gets selected | 0 selected | PASS |
| 2026-12-07 | UI | Settings → turn "Blur covers" off | positive | Saved as `false`; no blur or eye in the grid | same | PASS |
| 2026-12-07 | UI | Turn "Show cover thumbnails" off | negative | "Blur covers" switch disabled; enabled again when thumbnails are back on | same | PASS |
| 2026-12-07 | UI | Blur off, then reload | positive | Choice kept; no blur after reload | same | PASS |
| 2026-12-07 | UI | Mobile 375×812, light theme | positive | Blur overlay readable; (i) button stays on top and clickable; tapping the eye reveals without opening | same | PASS |
| 2026-12-07 | UI | Mobile: tap a blurred book's title | negative | Book opens as usual (not blocked by the blur) | Open flow started ("Can't open this book yet", expected after a reload clears session files) | PASS |

### Not tested
- Real phone and Firefox: not available here. The blur is plain CSS `filter`, which both support.
- Test data was removed afterwards (database, session storage, service worker and caches on `127.0.0.1:4008`). The stuck `web-reader` database on the pane's `localhost:4008` couldn't be deleted (the delete hung too). It only held default settings and is separate from your own browser.

## 2026-12-07 — Lasting Shelfmaster links (`#shelfmaster=<id>`)

Environment: browser pane (Chromium) at `http://localhost:4008`, with Shelfmaster's server (4010) and web app (4005) running and Shelfmaster's login gate switched off. Server CORS checked with `curl`.

### Unit tests
- **150 of 150 passed** (84 positive, 66 negative), 2 of them new. `node --check` is clean. Shelfmaster client and server: `tsc --noEmit` clean.

| Date | Suite / flow | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | open-link | `#shelfmaster=42`, `shelfmaster=7` | positive | 42, 7 | same | PASS |
| 2026-12-07 | open-link | empty, `0`, `-3`, `12abc`, `1.5`, a `#read=` hash | negative | null | same | PASS |
| 2026-12-07 | server CORS | preflight from `http://localhost:4008` on `read-link` | positive | origin echoed, credentials allowed | same | PASS |
| 2026-12-07 | server CORS | preflight from another origin on `read-link` | negative | only `http://localhost:4008` allowed (browser refuses) | same | PASS |
| 2026-12-07 | server CORS | other routes | negative | unchanged open policy (`*`, no credentials) | same | PASS |
| 2026-12-07 | server CORS | through the web app proxy (4005) | negative | Vite answers preflights without credentials | same; Bookshelf calls 4010 directly | PASS after fix |
| 2026-12-07 | link flow | read-link + download of book 3362 from `localhost:4008` | positive | 200, 3.2 MB, file name exposed | same | PASS |
| 2026-12-07 | link flow | reuse of the same token | negative | 404 | same | PASS |
| 2026-12-07 | link flow | not logged in (401, stubbed) | negative | toast with **Open Shelfmaster** button, link kept | same | PASS |
| 2026-12-07 | link flow | book not in Shelfmaster (id 1) | negative | "This book is no longer in Shelfmaster." | same | PASS |
| 2026-12-07 | link flow | Shelfmaster unreachable (stubbed) | negative | "Shelfmaster is not running or not reachable." | same | PASS |
| 2026-12-07 | link flow | server error 500 (stubbed) | negative | "Shelfmaster answered 500." | same | PASS |
| 2026-12-07 | link flow | `#shelfmaster=abc` | negative | ignored, no toast | same | PASS |

### Not tested
- Opening the reader itself from the link: in the pane, `indexedDB.open('web-reader')` never finishes (other databases open fine), so the app does not start. Deleting the pane's database was not allowed. The reader path is the same `openFromLink` used by the older `#read=` link, so only the download step is new.
- Hash kept while reading and removed on close, and reuse of the per-book tab from Shelfmaster's **Read** button: need the reader open (see above).
- Mobile preset: the change has no new layout, only toasts.

## 2026-12-07 — Categories from subfolder names

Environment: browser pane (Chromium, no `showDirectoryPicker`, so the session-folder path was used with a stubbed file picker and generated EPUBs) at desktop and 375×812. Test data in the pane's `web-reader` database and `sessionStorage` was removed afterwards.

### Unit tests
- **148 of 148 passed** (83 positive, 65 negative), 11 of them new. `node --check` is clean.

| Date | Suite / flow | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | scanner | `subfolderOf` of nested and one-level paths | positive | `Fiction/Fantasy`, `Novel` | same | PASS |
| 2026-12-07 | scanner | `subfolderOf` of a file in the folder itself, empty path | negative | empty | same | PASS |
| 2026-12-07 | scanner | new books get the category of their full subfolder path, one category per subfolder | positive | `Fiction/Fantasy`, `Fiction`, none for a loose book | same | PASS |
| 2026-12-07 | scanner | existing category with the same name (other case) is reused | positive | no duplicate | same | PASS |
| 2026-12-07 | scanner | subfolder `favorites` | positive | built-in Favorites | same | PASS |
| 2026-12-07 | scanner | folder setting makes rescans use subfolders | positive | category `History` | same | PASS |
| 2026-12-07 | scanner | old folder record without the setting | negative | no category, no new categories | same | PASS |
| 2026-12-07 | scanner | known book moved to another subfolder | negative | keeps Favorites, no new category | same | PASS |
| 2026-12-07 | scanner | `applyFolderCategories` sorts only books without a category | positive | 1 sorted, Favorites and loose book unchanged | same | PASS |
| 2026-12-07 | scanner | `applyFolderCategories` on another folder | negative | 0 sorted | same | PASS |
| 2026-12-07 | Add folder | folder with subfolders | positive | "Category from subfolder name" offered and preselected, hint shown | same | PASS |
| 2026-12-07 | Add folder | switch to "No category" and back | positive | hint hides and shows | same | PASS |
| 2026-12-07 | Add folder | outside click on the dialog | negative | stays open | same | PASS |
| 2026-12-07 | Add folder | Start scan (5 books) | positive | Fiction 1, Fiction/Fantasy 2, History 1, No category 1 | same | PASS |
| 2026-12-07 | Add folder | Cancel (mobile) | negative | nothing added | same | PASS |
| 2026-12-07 | Add folder | folder without subfolders | negative | option not offered, default No category | same | PASS |
| 2026-12-07 | Import files | loose files | negative | option not offered | same | PASS |
| 2026-12-07 | Folders | rescan with a new `Poetry/Verse.epub` | positive | 1 added to new category Poetry, 5 unchanged | same | PASS |
| 2026-12-07 | Folders | row shows "Categories from subfolders" when on | positive | shown, hidden after turning off | same | PASS |
| 2026-12-07 | Folders | "Stop using subfolders as categories" | positive | setting off, toast, categories kept | same | PASS |
| 2026-12-07 | Folders | "Use subfolders as categories", Cancel | negative | nothing changes | same | PASS |
| 2026-12-07 | Folders | "Use subfolders as categories", confirm | positive | book without category sorted, Favorites book and loose book unchanged | toast said "1 books" | PASS after fix (toast reworded) |
| 2026-12-07 | Add folder | dialog at 375×812 | positive | fits, readable | same | PASS |

Not tested: the Chromium folder-handle path (`showDirectoryPicker` is missing in the pane); it uses the same `askImportOptions` and `scanEntries` code as the tested path.

## 2026-12-07 — Open a book from Shelfmaster (`#read=` link)

Environment: browser pane (Chromium) at desktop and 375×812, Shelfmaster running locally (server 4010, client 4005). Test data in the pane's `web-reader` database was removed afterwards.

### Unit tests
- **138 of 138 passed** (77 positive, 61 negative). `node --check` is clean.

| Date | Suite / flow | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | open-link | reads the file URL from `#read=` | positive | URL | same | PASS |
| 2026-12-07 | open-link | missing, empty, non-http (`javascript:`), malformed link | negative | null | same | PASS |
| 2026-12-07 | open-link | file name from Content-Disposition (UTF-8 and plain) | positive | name | same | PASS |
| 2026-12-07 | open-link | no / unusable Content-Disposition | negative | null | same | PASS |
| 2026-12-07 | open-link | library book by id, then by unique file name | positive | matching book | same | PASS |
| 2026-12-07 | open-link | unknown, ambiguous (2 same names), no name, empty library | negative | null | same | PASS |
| 2026-12-07 | Shelfmaster API | `POST /books/:id/read-link`, then `GET /reader-file/:token` | positive | 200, EPUB, CORS + exposed Content-Disposition | same | PASS |
| 2026-12-07 | Shelfmaster API | token used twice / unknown token / unknown book | negative | 404 with message | same | PASS |
| 2026-12-07 | Shelfmaster UI | Read button in the book detail | positive | opens `localhost:4008/#read=<file URL>` | same | PASS |
| 2026-12-07 | Shelfmaster UI | pop-up blocked | negative | error toast, no request | same | PASS |
| 2026-12-07 | Reader | book not in library (guest) | positive | opens, toast, no books / locations / annotations / reading time saved | same | PASS |
| 2026-12-07 | Reader | bookmark on a guest book | negative | toast, nothing saved | same | PASS |
| 2026-12-07 | Reader | book in library (file name match), link sent to an open tab (`hashchange`) | positive | opens as that book, progress saved, link cleared | same | PASS |
| 2026-12-07 | Reader | expired link | negative | "link has expired" toast | same | PASS |
| 2026-12-07 | Reader | Shelfmaster not reachable | negative | "not running or not reachable" toast | "Failed to fetch" | PASS after fix |
| 2026-12-07 | Reader | open from link at 375×812 | positive | reader opens | same | PASS |

Not tested: the real pop-up opening a new tab (the browser pane blocks pop-ups started by automation; `window.open` was stubbed to check the URL), and the matched-by-id path end to end (covered by the unit test).

## 2026-12-07 — Faster import, time-left estimate, "Bookshelf" name

Environment: browser pane (Chromium) at desktop and 375×812; Firefox 161 headless for unit tests. All test data was in `web-reader-test`, or in the pane's `web-reader` database, which was deleted afterwards.

### Unit tests
- **132 of 132 passed in Chrome and in Firefox 161** (74 positive, 58 negative). `node --check` is clean.

| Date | Suite | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | scanner | preparedInOrder keeps the original order (uneven delays) | positive | input order | same | PASS |
| 2026-12-07 | scanner | preparedInOrder runs at most `limit` at once | positive | highest 4 | 4 | PASS |
| 2026-12-07 | scanner | preparedInOrder passes a failed item on as `{ error }`, continues | negative | error in place, others ok | same | PASS |
| 2026-12-07 | scanner | preparedInOrder with no items | negative | nothing | same | PASS |
| 2026-12-07 | scanner | many files with a renamed copy of book 1 | negative | 5 added, 1 duplicate | same | PASS after fix |
| 2026-12-07 | scanner | all earlier scanner tests (relink, missing, broken files, cancel) | both | unchanged | same | PASS after fix |
| 2026-12-07 | format | formatTimeLeft seconds / minutes | positive | about 28 s / 20 min / 50 s / 2 min left | same | PASS |
| 2026-12-07 | format | formatTimeLeft too early, finished, bad input | negative | empty | same | PASS |

### Import speed (Chromium on PC, 150 generated books, each with a 1.7 MB cover)
| Version | Run 1 | Run 2 |
|---|---|---|
| One book at a time (old) | 8.4 s | 10.6 s |
| 4 books ahead (new) | 6.3 s | 6.5 s |

The gain is about 30–40%. Making thumbnails and saving stay one at a time. Phones are not measured; there, file reads overlapping should help more than CPU.

### UI flows
| Date | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|
| 2026-12-07 | Import 150 books with the progress dialog | positive | count, then "· about N s left", ends at "150 of 150" | "36 of 150 · about 5 s left" … "150 of 150"; 150 added | PASS |
| 2026-12-07 | First updates of the dialog | negative | no estimate before 3 books | "0 of 150" … "3 of 150" | PASS |
| 2026-12-07 | Stop at book 10 (mobile 375×812, full rescan) | negative | "Stopping…", only finished books saved, nothing marked missing | 11 added, cancelled, 0 missing | PASS |
| 2026-12-07 | Long folder name and path on mobile, 1.500 books | positive | label "84 of 1.500 · about 34 s left", path truncated | same | PASS |

### Bugs found and fixed
- The new loop read `prepared.file` instead of `prepared.value.file`, so every book failed (8 scanner tests). PASS after fix.
- Older bug: a renamed copy of a book added earlier in the same scan was added twice, because that book wasn't saved yet. It now counts as a duplicate. PASS after fix.

### Not tested
- Import speed on an Android phone: no device here. The pane was hidden during part of the test, so the time-based Stop was replaced by clicking Stop at a fixed book.

## 2026-12-07 — Phase 4 (reading goals, tap zones, page turn animation, Firefox)

Environment:
- Claude desktop browser pane (Chromium), desktop and mobile 375×812.
- Firefox 161 for Windows, headless, driven through WebDriver BiDi. No download needed: it's the installed Firefox.
- The pane's `web-reader` database held only test data and was emptied afterwards. Goals, tap zones, and animation were reset to their defaults.

### Unit tests — `tests/index.html`
- **125 of 125 passed in Chrome and in Firefox 161** (71 positive, 54 negative).
- `node --check` is clean for every file in `js/`, `sw.js`, and `tests/`.

| Date | Suite | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | reader-controls | default zones match `tapMode` sides / next | positive | prev·menu·next per row; 6× next | same | PASS |
| 2026-12-07 | reader-controls | a valid saved grid is used | positive | saved grid | same | PASS |
| 2026-12-07 | reader-controls | missing / short / unknown grid falls back (older saves) | negative | default from `tapMode` | same | PASS |
| 2026-12-07 | reader-controls | zoneAt rows and columns | positive | 0, 4, 8, 2 | same | PASS |
| 2026-12-07 | reader-controls | zoneAt clamps edges and outside taps | negative | 8, 6, 0 | same | PASS |
| 2026-12-07 | reader-controls | every action has a label; new settings have defaults | positive | `tapZones: null`, valid animation | same | PASS |
| 2026-12-07 | reader-controls | slide keyframes follow direction; fade ends opaque | positive | ±40px, opacity 1 | same | PASS |
| 2026-12-07 | reader-controls | none / unknown / missing style | negative | no keyframes | same | PASS |
| 2026-12-07 | reading-stats | goalProgress fraction and met, never overfills | positive | 0,5 / 1 met / 1 met | same | PASS |
| 2026-12-07 | reading-stats | goalProgress with no goal or negative time | negative | 0, not met | same | PASS |
| 2026-12-07 | reading-stats | booksFinishedIn counts the year (31 Dec 23:00 included) | positive | 2026: 2, 2025: 1 | same | PASS |
| 2026-12-07 | reading-stats | no finish date / not finished / empty | negative | 0 | 0 | PASS |
| 2026-12-07 | state | finishing records the date once | positive | first date kept | same | PASS |
| 2026-12-07 | state | unread / reading clears the date | negative | null, progress 0 | same | PASS |
| 2026-12-07 | backup | newer progress brings `finishedAt` | positive | 500 | 500 | PASS |
| 2026-12-07 | backup | format 2 book without `finishedAt` | negative | null | null | PASS |

### UI flows

| Date | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|
| 2026-12-07 | Goals: 12 of 30 min, 1 of 12 books (book from 2025 and book without a date not counted) | positive | rings 40% and 8% | same | PASS |
| 2026-12-07 | Goals chart: dashed goal line, green bars for days that reached it, legend, tooltip "goal reached" | positive | as listed | same | PASS |
| 2026-12-07 | Set goals dialog: outside click | negative | stays open | stays open | PASS |
| 2026-12-07 | Set goals: daily 30 → 10, Save | positive | "Goal reached today!", saved | same | PASS |
| 2026-12-07 | Goals Off (0) | negative | "No goal set", no goal line or legend | same | PASS |
| 2026-12-07 | Finishing a book (reaching the end) records `finishedAt` | positive | status finished + date | same | PASS |
| 2026-12-07 | Tap right / left / middle (default grid) | positive | next, previous, menu | same | PASS |
| 2026-12-07 | Custom grid: top-right bookmark, top-left nothing, bottom-right auto turn (tap again stops) | positive | bookmark toast; nothing; toolbar on/off | same | PASS |
| 2026-12-07 | Tap zones settings: change a dropdown, Reset | positive | saved; back to default (null) | same | PASS |
| 2026-12-07 | Slide animation forward and back; fade; none | positive | +40px / −40px / fade / no animation | same | PASS after fix |
| 2026-12-07 | Previous on the first page | negative | no move, no animation | same | PASS |
| 2026-12-07 | `nextPage()` (auto turn, read aloud) across chapters and at the end of the book | positive / negative | 9 turns, then false | same | PASS |
| 2026-12-07 | Mobile 375×812: goal cards, Layout (animation), Controls (tap grid) | positive | no horizontal overflow | fits (grid 300 px) | PASS |
| 2026-12-07 | Firefox: import a book (file input route), cover, open, page turn + animation, tap zones, menu | positive | works | same | PASS |
| 2026-12-07 | Firefox: Read aloud building blocks (91 sentences, CSS Highlight API present), dictionary lookup, statistics | positive | works | same | PASS |
| 2026-12-07 | Firefox screenshots: library, statistics with goals, tap grid, 6-button selection popover | positive | same layout as Chrome | same | PASS |
| 2026-12-07 | Service worker v3 → v4 | positive | v3 deleted, v4 holds all 52 ASSETS | same | PASS |
| 2026-12-07 | GitHub Pages: https://melanialani.github.io/bookshelf/ | positive | loads, SW active, 50 files cached (v3 push) | same | PASS |

### Bugs found and fixed during testing
- The page turn animation was first tied to the `relocated` event, which can come about 1 s late (for example in a background tab). `turn()` now waits for epub.js, checks that the location really changed, and animates right away. That also removed a `pendingTurn` flag, and `nextPage()` now reuses `turn()`.
- The tap zone grid was too tall on phones. It is now at most 300 px wide.

### Notes and not tested
- **Firefox:** tested only Firefox for PC (161, headless).
  - Firefox for Android was not tested.
  - Headless Firefox has no voices, so speech itself wasn't heard. The sentence splitting and the highlight API were checked.
  - Folder memory is a Chromium-only feature, as before. Firefox picks the folder or files once per session.
- **Older books:** books finished before this phase have no finish date, so they don't count toward the yearly goal.
- **Tap zones:** the side columns are now one third of the width each. The old side area was 28%.

## 2026-12-07 — Phase 3 (dictionary, read aloud, vocabulary, statistics, auto page turn, colors)

Environment: Claude desktop browser pane (Chromium), desktop 1024×768 and mobile 375×812, light and dark. Test books generated in the browser with `makeEpub`. The pane's `web-reader` database held only test data and was emptied afterwards.

### Unit tests — `tests/index.html`
**109 of 109 passed** (62 positive, 47 negative). Syntax check (`node --check`) clean for every file in `js/`, `sw.js`, and `tests/`.

| Date | Suite | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | morphology | cleanWord trims punctuation, curly quotes, possessive, case | positive | `running`, `hello`, `john` | same | PASS |
| 2026-12-07 | morphology | cleanWord with empty / null / punctuation only | negative | `''` | `''` | PASS |
| 2026-12-07 | morphology | base forms: studies→study, running→run, boxes→box, wolves→wolf, happily→happy | positive | in candidates, word itself first | same | PASS |
| 2026-12-07 | morphology | no duplicates; stems under 2 letters skipped (`is`, `cat`) | negative | unchanged list | same | PASS |
| 2026-12-07 | dictionary | shardKey first two letters, padded (`ap`, `a_`) | positive | as listed | same | PASS |
| 2026-12-07 | dictionary | shardKey maps digits, apostrophes, accents to `_` | negative | `_d`, `o_`, `_l` | same | PASS |
| 2026-12-07 | dictionary | buildEntry groups senses by part of speech | positive | noun, verb | same | PASS |
| 2026-12-07 | dictionary | buildEntry for a record with no senses / IPA | negative | no groups, null IPA | same | PASS |
| 2026-12-07 | dictionary | findEntries: went→go, "Running,"→running+run, studies→study | positive | as listed | same | PASS |
| 2026-12-07 | dictionary | findEntries for unknown or blank text | negative | `[]` | `[]` | PASS |
| 2026-12-07 | tts | splitSentences splits and keeps positions | positive | 3 sentences, offsets match | same | PASS |
| 2026-12-07 | tts | no split after `Mr.` or initials | positive | 2 sentences | same | PASS |
| 2026-12-07 | tts | empty / punctuation-only / no end mark | negative | `[]`, `[]`, 1 sentence | same | PASS |
| 2026-12-07 | tts | sortVoices English first by name, input unchanged | positive | A, Z, B | same | PASS |
| 2026-12-07 | tts | sortVoices with no voices | negative | `[]` | `[]` | PASS |
| 2026-12-07 | tts | speechOptions from reader settings | positive | voice, rate, pitch | same | PASS |
| 2026-12-07 | vocabulary | new item: id lowercased, trimmed word, book title, defaults | positive | as listed | same | PASS |
| 2026-12-07 | vocabulary | missing / blank word throws | negative | "Missing word." | same | PASS |
| 2026-12-07 | vocabulary | flashcard order: learning first, least recently reviewed first | positive | c, b, a | same | PASS |
| 2026-12-07 | vocabulary | CSV escapes quotes, commas, new lines; local date | negative | RFC 4180 quoting, `2026-12-07` | same | PASS |
| 2026-12-07 | vocabulary | CSV with no words | negative | header only | same | PASS |
| 2026-12-07 | reading-stats | daysBefore across month and year | positive | `2026-11-30`, `2025-12-31` | same | PASS |
| 2026-12-07 | reading-stats | countedGap clamps negative and idle gaps | negative | 0 / 5 min cap | same | PASS |
| 2026-12-07 | reading-stats | addReading creates and adds | positive | id `date|book`, ms summed | same | PASS |
| 2026-12-07 | reading-stats | dailyTotals fills empty days, oldest first | positive | `[7, 0, 8]` | same | PASS |
| 2026-12-07 | reading-stats | streak from today, and from yesterday | positive | 3, 2 | same | PASS |
| 2026-12-07 | reading-stats | streak breaks on gap / day under 1 min; books on one day add up | negative | 0, 0, 1, 1 | same | PASS |
| 2026-12-07 | reading-stats | bookTotals per book, most read first | positive | b2 then b1 | same | PASS |
| 2026-12-07 | reading-stats | summarize today / 7 days / all time / pages / streak | positive | 1, 3, 7 min, 4 pages, 1 | same | PASS |
| 2026-12-07 | reading-stats | summarize with no records | negative | all zero | same | PASS |
| 2026-12-07 | colors | colorForName stable and in the palette | positive | palette id | same | PASS |
| 2026-12-07 | colors | colorForName for empty / null | negative | palette id, equal | same | PASS |
| 2026-12-07 | colors | posTone noun blue, verb green | positive | as listed | same | PASS |
| 2026-12-07 | colors | posTone unknown label | negative | teal | teal | PASS |
| 2026-12-07 | colors | toneStyle sets both variables | positive | `--tone` + `--tone-soft` | same | PASS |
| 2026-12-07 | colors | categoryTone: favorites pink, no category teal, others by id | positive | as listed | same | PASS after fixing the test (it used wrong ids) |
| 2026-12-07 | format | dayKey local date (00:30 and 23:59) | positive | local date | same | PASS |
| 2026-12-07 | format | formatDuration `45 min`, `2 h 5 min`, `3 h`, `1.500 h` | positive | as listed | same | PASS |
| 2026-12-07 | format | formatDuration under 1 min / null / negative | negative | `< 1 min` | same | PASS |
| 2026-12-07 | backup | merge: more recently reviewed word wins, new word added | positive | old, new | same | PASS |
| 2026-12-07 | backup | merge: longer reading day wins (no double counting) | positive | 800 ms kept, new day added | same | PASS |
| 2026-12-07 | backup | format 2 backup without words / statistics validates and merges | negative | empty lists, book kept | same | PASS |
| 2026-12-07 | backup | format 4 (newer) rejected | negative | "newer version" | same | PASS |

### UI flows (browser pane)

| Date | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|
| 2026-12-07 | Dictionary lookups: went, ran, children, "Running," | positive | base word entries | go, run, child, running + run | PASS |
| 2026-12-07 | Dictionary: unknown word, blank search | negative | "not found" / no request | same | PASS |
| 2026-12-07 | Dictionary offline without the download, then Retry online | negative | offline message, retry works | same | PASS |
| 2026-12-07 | Dictionary: Similar link, Back, "Show N more" | positive | navigates and returns | same | PASS |
| 2026-12-07 | Define from a book selection saves the sentence with the star | positive | sentence "Mr. Smith studies the ancient maps." | same | PASS |
| 2026-12-07 | Unsave a word, then Undo | positive | word restored | same | PASS |
| 2026-12-07 | Download whole dictionary (528 files), Stop, Delete (cancel + confirm) | positive / negative | progress, stop, confirm dialog | 14–22 s on localhost, stop and delete work | PASS |
| 2026-12-07 | Dictionary dialog: outside click | negative | stays open | stays open | PASS |
| 2026-12-07 | Read aloud, page mode: every sentence once, in order, pages turn | positive | 219 of 219 sentences | 219, no duplicates | PASS after fix |
| 2026-12-07 | Read aloud, scroll mode and after switching modes | positive | 219 of 219, chapters continue | same | PASS after fix |
| 2026-12-07 | Read aloud: pause/resume, speed, jump to chapter, Read from selection | positive | resumes current sentence, follows jump | same | PASS |
| 2026-12-07 | Read aloud: sleep timer, Stop, close book, start auto turn | positive | stops cleanly, one mode at a time | same | PASS |
| 2026-12-07 | Read aloud: voice error | negative | toast "Reading stopped…" | same | PASS |
| 2026-12-07 | Read aloud settings: voice, speed, pitch, Test; persists | positive | saved voice used | same (9 voices) | PASS |
| 2026-12-07 | Auto page turn: interval, pause, continue, manual turn resets countdown, end-of-book toast | positive | as listed | same | PASS after fix |
| 2026-12-07 | Auto scroll: 200 px/s, pause, stop, end detected, flow change ends mode | positive | ~300 px in 1,5 s; end in ~3 s | same | PASS after fix |
| 2026-12-07 | Statistics: empty state | negative | empty message | same | PASS |
| 2026-12-07 | Statistics: totals, streak, chart tooltips, most read | positive | 2 h 50 min / 7 days, streak 3, 4 h / 261 pages | same | PASS |
| 2026-12-07 | Reading tracker: page turns counted once, flush on hide, hidden time not counted | positive / negative | 2 pages, no hidden time | same | PASS after fix |
| 2026-12-07 | Vocabulary: search, no match, Export CSV, delete (cancel + confirm) | positive / negative | as listed | same | PASS |
| 2026-12-07 | Flashcards: reveal, Still learning / I know it, round score, Practice again | positive | 2 known, 1 learning | same | PASS after fix |
| 2026-12-07 | Colors: shelves, categories, tags, covers, parts of speech in light and dark; contrast ≥ 4.5:1 | positive | readable, varied | same | PASS |
| 2026-12-07 | Mobile 375×812: vocabulary, flashcards, statistics, floating bars | positive | no horizontal overflow | fits (bars 166 px and 212 px) | PASS after fix |
| 2026-12-07 | Mobile: selection popover with 6 actions | positive | one row | one row | PASS after fix |
| 2026-12-07 | Service worker update v2 → v3 | positive | old shell cache deleted, v3 holds all 50 ASSETS, dictionary cache kept | same | PASS after fix |

### Bugs found and fixed during testing
- Download all parsed every dictionary file into memory. It now only stores the files, and at most 24 parsed files stay in memory.
- The sleep timer label showed "null".
- Read aloud in scroll mode read sentences twice and skipped half a chapter. Page mode skipped pages because the position was stale.
- `rendition.off('relocated', undefined)` threw when stopping a mode.
- Auto scroll never detected the end of the book.
- The flashcard deck reset itself right after opening.
- Opening a book counted two page turns.
- Time read just before hiding the tab was not saved.
- CSV and backup dates used UTC instead of the local date.
- The settings stepper showed float noise (`1.2000000000000002`).
- **Service worker update deleted the downloaded dictionary**, because it removed every cache starting with `web-reader-`. It now removes only old app-shell caches (`web-reader-v<number>`).
- The chart day labels were about 6,6 px on phones. Bigger units under 560 px wide keep them at about 11 px.
- On phones the sixth selection action ("Read") wrapped onto its own line.

### Not tested
- Real Android phone and Firefox. The CSS Custom Highlight API (the sentence highlight in Read aloud) is missing in older Firefox versions, so reading still works there but without the highlight.
- Voices differ per device. Only the 9 voices of this Windows machine were tried.
- Dictionary download speed over a real mobile network (tested on localhost only).

## 2026-12-07 — Phase 2 (reader display, themes, annotations, search, text replacement)

Environment: Claude desktop browser pane (Chromium), desktop 1024×768 and mobile 375×812. Test book generated in the browser (4 chapters × 40 paragraphs).

### Unit tests — `tests/index.html`
**67 of 67 passed** (37 positive, 30 negative). Database `web-reader-test`, reset before every test.

| Suite | Case | Kind | Result |
|---|---|---|---|
| format | formatNumber uses dots for thousands (`1.250`) | positive | PASS |
| format | formatDecimal uses a comma (`4,8`, `1.234,6`) | positive | PASS |
| format | formatPercent formats fractions (`99,5%`) | positive | PASS |
| format | formatBytes picks a unit (`1,5 KB`, `8 MB`) | positive | PASS |
| format | null / undefined / 0 give `0` and `0 B` | negative | PASS |
| format | formatDate shows `—` without a date | negative | PASS |
| format | daysSince returns Infinity for a missing timestamp | negative | PASS |
| epub-meta | reads title, author, sort name, tags, series, description | positive | PASS |
| epub-meta | small cover thumbnail from EPUB 3 and EPUB 2 covers (< 30 KB) | positive | PASS |
| epub-meta | book without a cover gives no thumbnail | negative | PASS |
| epub-meta | missing title falls back to the file name | negative | PASS |
| epub-meta | EPUB without container.xml is rejected | negative | PASS |
| epub-meta | non-ZIP file is rejected | negative | PASS |
| epub-meta | book id is stable and depends on file size | positive | PASS |
| scanner | adds new books with the chosen category | positive | PASS |
| scanner | second scan leaves known books unchanged | positive | PASS |
| scanner | moved file is relinked, keeps progress and category | positive | PASS |
| scanner | books not found in a full rescan are marked missing | negative | PASS |
| scanner | broken file reported, valid one still added | negative | PASS |
| scanner | same file twice in one scan = duplicate | negative | PASS |
| scanner | cancelled scan does not mark books missing | negative | PASS |
| backup | accepts format 2 and format 1 | positive | PASS |
| backup | rejects other apps / no books / null | negative | PASS |
| backup | rejects unknown and newer formats | negative | PASS |
| backup | merge maps categories by name, adds new ones | positive | PASS |
| backup | merge keeps the newer reading progress | positive | PASS |
| backup | merge skips existing roots / notes / assets, unlinks folder handles | negative | PASS |
| backup | merge drops an undefined category reference | negative | PASS |
| replace-rules | plain replacement is case-insensitive by default | positive | PASS |
| replace-rules | match case | positive | PASS |
| replace-rules | whole word, unicode aware | positive | PASS |
| replace-rules | regex with groups (`$2/$1`) | positive | PASS |
| replace-rules | plain replacement treats `$` literally | positive | PASS |
| replace-rules | rules apply in order | positive | PASS |
| replace-rules | book scope and disabled rules | negative | PASS |
| replace-rules | validation: empty find, bad regex, empty-match pattern | negative | PASS |
| replace-rules | invalid rules are skipped, others still apply | negative | PASS |
| replace-rules | document replacement changes text only (not markup, script, style) | positive | PASS |
| replace-rules | no rules / no document does nothing | negative | PASS |
| replace-rules | saveRule stores and updates, deleteRule removes | positive | PASS |
| replace-rules | saveRule refuses an invalid rule | negative | PASS |
| reader-style | default CSS: size, theme colors, publisher font kept | positive | PASS |
| reader-style | text options produce matching rules | positive | PASS |
| reader-style | zero spacing is applied, not treated as "Default" | negative | PASS |
| reader-style | publisher colors leave page colors alone | positive | PASS |
| reader-style | custom font `@font-face` only with a URL | positive | PASS |
| reader-style | unknown font ids fall back to publisher font | negative | PASS |
| reader-style | surface vars: colors, margins, image, tile, dim | positive | PASS |
| reader-style | background image off without id or URL | negative | PASS |
| reader-style | isDarkColor detects dark / light | positive | PASS |
| reader-style | isDarkColor treats invalid input as light | negative | PASS |
| themes & assets | snapshot keeps exactly the theme keys | positive | PASS |
| themes & assets | built-in theme clears the background image | positive | PASS |
| themes & assets | save, apply, delete a custom theme | positive | PASS |
| themes & assets | deleting a theme keeps an image still in use | negative | PASS |
| themes & assets | deleting a theme removes an unused image | positive | PASS |
| themes & assets | deleting an unknown theme does nothing | negative | PASS |
| themes & assets | asset validation accepts fonts and images | positive | PASS |
| themes & assets | rejects wrong type, missing, > 8 MB files | negative | PASS |
| annotations | add, list sorted by position, update, delete | positive | PASS |
| annotations | invalid annotations are refused and not stored | negative | PASS |
| annotations | removing a book removes its annotations | positive | PASS |
| annotations | bookmarkOnPage finds a bookmark in the page range | positive | PASS |
| annotations | bookmarkOnPage returns null when none on the page | negative | PASS |
| annotations | Markdown export groups by chapter, includes notes | positive | PASS |
| annotations | Markdown export of a book without annotations | negative | PASS |
| annotations | isMark only for highlight / underline | positive | PASS |

### UI flows (browser pane)
| # | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|
| 1 | Open book, two-page spread | positive | Book renders in 2 columns, status bar shows chapter / clock | As expected | PASS |
| 2 | Aa → Text: size +2, line spacing + | positive | Text grows live, position kept | As expected | PASS |
| 3 | Aa → Colors: Dark theme | positive | Dark page, light text | Page stayed **white** (Chrome iframe color-scheme mismatch). Fixed with `color-scheme: light` on `.reader-stage`; retested | PASS after fix |
| 4 | Save theme: click outside the dialog | negative | Dialog stays open | Stays open | PASS |
| 5 | Save theme: Save with empty name | negative | Nothing saved, input refocused | As expected | PASS |
| 6 | Save theme: Cancel | negative | No theme added | 0 themes | PASS |
| 7 | Save theme "Night reading" | positive | Swatch added and selected, toast | As expected | PASS |
| 8 | Background image: pick a `.txt` file | negative | Error toast, nothing changes | "Pick an image file (PNG, JPG, WebP, or GIF)." | PASS |
| 9 | Background image: pick a PNG | positive | Image behind the text | As expected | PASS |
| 10 | Select text → yellow highlight | positive | Highlight drawn and stored | Stored but **not drawn** (epub.js rejects a class with spaces). Fixed (`wr-highlight`); retested, persists after reload | PASS after fix |
| 11 | Tap a highlight | positive | Mark popover opens next to the mark | Popover closed instantly, then appeared at top-left. Fixed tap handling and anchoring; retested | PASS after fix |
| 12 | Add note to a highlight | positive | Note saved, shown in popover | As expected | PASS |
| 13 | Change color yellow → blue | positive | Mark recolored | As expected | PASS |
| 14 | Switch highlight → underline | positive | Colored line under the text | Drew a **box** (epub.js rect stroke). Fixed with CSS; retested | PASS after fix |
| 15 | Delete mark → Cancel | negative | Mark kept | Kept | PASS |
| 16 | Delete mark → Delete | positive | Mark removed from page and storage | As expected | PASS |
| 17 | Bookmarks tab with no bookmarks | negative | Empty-state text | "No bookmarks yet…" | PASS |
| 18 | Add bookmark | positive | Filled icon, toast, listed with snippet | Listed, but snippet glued paragraphs ("ahead.Paragraph"). Fixed; retested | PASS after fix |
| 19 | Tap bookmark again | positive | Bookmark removed, toast | "Bookmark removed." | PASS |
| 20 | Highlights filter by a color with no marks | negative | "No highlights in this color." | As expected | PASS |
| 21 | Click a highlight in the list | positive | Jumps to it | As expected | PASS |
| 22 | Search with 1 character | negative | "Type at least 2 characters." | As expected | PASS |
| 23 | Search "zebra" | negative | "No results" | As expected | PASS |
| 24 | Search "Paragraph 30" → open Chapter 3 result | positive | Jumps to the hit, hit highlighted | Landed **one spread early** (epub.js race). Fixed with `displayAt()`; retested (also fixes reopening a book at a later page) | PASS after fix |
| 25 | Text replacement: Save with empty find | negative | "Enter the text to find." | As expected | PASS |
| 26 | Text replacement: regex `(colour` | negative | "Invalid pattern…" | As expected | PASS |
| 27 | Rule `colour → color`, Try it | positive | Preview "The color of colors" | As expected | PASS |
| 28 | Save rule, Done | positive | Book shows "color", position kept | As expected | PASS |
| 29 | Search after rule | positive | "colour of" = no results, "color of" = 160 | As expected | PASS |
| 30 | Delete rule (confirm) | positive | Rule gone, original text back | As expected | PASS |
| 31 | Layout: Scroll, then Pages | positive | Flow switches, position kept | As expected | PASS |
| 32 | Controls: status bar off / on | positive | Bar hides / shows | As expected | PASS |
| 33 | Delete custom theme → Cancel, then Delete | negative / positive | Kept, then removed; image kept while still in use | As expected | PASS |
| 34 | Remove background image | positive | Image asset deleted | 1 → 0 assets | PASS |
| 35 | Mobile 375×812: display panel, navigator, page | positive | Usable layout | Rows wrapped needlessly and side panels' shadows leaked onto the page edges. Fixed both; retested | PASS after fix |
| 36 | Service worker v2 | positive | All assets cached for offline | 37 of 37 cached, update waiting | PASS |

### Not covered here
- Real folder access (`showDirectoryPicker`): not available in the browser pane. Covered by scanner unit tests with generated files.
- Wake Lock, full screen, and custom font upload on a real phone: the pane can't confirm these visually. Font validation is unit-tested.
- Export notes / backup download: file saving was not triggered in the pane. The Markdown and backup logic is unit-tested.

## 2026-12-07 — Renamed to "Quire"

| Date | Area | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | UI | Open the app (desktop) | positive | Tab title and sidebar header "Quire" | "Quire" / "Quire" | PASS |
| 2026-12-07 | PWA | manifest.webmanifest | positive | name and short_name "Quire" | same | PASS |
| 2026-12-07 | backup | Restore a file from another app | negative | "This is not a Quire backup file." | same (unit test) | PASS |
| 2026-12-07 | backup | Internal app id still `web-reader` | positive | old backups still restore | accepts current and older formats | PASS |
| 2026-12-07 | unit | tests/index.html in the browser | positive | all pass | 152 of 152 (85 positive, 67 negative) | PASS |

## 2026-12-07 — Font size in 0.5% steps, margins are the real distance to the text

Cause found: epub.js pads the page body on its own, on top of the margin settings: 20px top/bottom plus half the page gap left/right in page mode, and 1/12 of the width per side in scroll mode. With every margin at 0 the text still started 20px (page mode) or 84px (scroll mode, desktop) from the edge.

Other text settings checked in a real book page (computed style in the iframe): size, bold, font, line spacing, paragraph spacing, indent, letter and word spacing, alignment, hyphenation, text color, dim. All apply.

| Date | Area | Case | Kind | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | unit | tests/index.html | positive | all pass | 158 of 158 (89 positive, 69 negative) | PASS |
| 2026-12-07 | Size stepper | + from 100% twice | positive | 100,5% then 101%, setting 100.5 / 101 | same; book body 15,92px at 99,5% | PASS |
| 2026-12-07 | Size stepper | − at 60,5% twice / + at 239,5% twice | negative | stops at 60% / 240%, button disabled | same | PASS |
| 2026-12-07 | Size stepper | saved value 110 from the old 10% steps | negative | shows 110% | same | PASS |
| 2026-12-07 | Margins, desktop 1024px, two pages | defaults 36/36/40 | positive | text at 36 left, 36 right, 40 top | 36 / 36 / 40 | PASS |
| 2026-12-07 | Margins, desktop | all 0 (gap 40, then gap 80) | positive | text flush with the edges | 0 / 0 / 0 both | PASS |
| 2026-12-07 | Margins, desktop | left 24, right 12, top 24 | positive | 24 / 12 / 24 | same | PASS |
| 2026-12-07 | Margins, desktop, scroll mode | left/right 0, then 24 | positive | text at the margin | left 0 / 24; right side has the 15px scrollbar inside the margin (desktop only) | PASS |
| 2026-12-07 | Margins, mobile 375px, page mode | 0 and 8 | positive | text at 0 / 8 | same; page 2 top and bottom 0 | PASS |
| 2026-12-07 | Margins, mobile, page mode | first page of a chapter, top 0 | negative | the book's own heading margin stays (publisher styling) | h1 at 21px (its 0,67em margin) | PASS |
| 2026-12-07 | Margins, mobile, scroll mode | 0 and 16 | positive | 0 / 16 | same | PASS |
| 2026-12-07 | Page mode | no padding at the bottom | negative | last line not cut off | no line past the stage | PASS |
| 2026-12-07 | Layout tab | Gap hint | positive | "Space between the two pages on wide screens." | same | PASS |

Not tested: a real Android phone and Firefox (browser pane only). Vertical-writing books (epub.js pads those the other way round; the top/bottom override then has no effect, left/right 20px stays).
Existing readers who saved their own margins now get exactly those numbers, so their text sits 20px closer to the edge than before (page mode).
