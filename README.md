# Bookshelf

An offline EPUB reader that runs in the browser. Your books stay on your device: the app reads them from your folder and remembers where they are. Nothing is uploaded.

## Features
- **Library:** grid or list view with cover, title, author, series, tags, and description.
- **Search** by title, author, series, or tag. **Filters** by author, tag, and series (searchable pickers).
- **Sort** by recently read, recently added, title, author, series, or progress.
- **Shelves:** Reading, Unread, Finished, Missing files.
- **Categories:** one category per book. Favorites is built in.
  - Assign a category on import, from book details, or for many books at once (Select, then Category).
- **Folders:** add a folder (subfolders included) or import single files.
  - **Rescan** when files were added or moved.
  - **Change location** when the whole folder moved.
  - Moved books keep their progress, category, and notes. They are matched by file name and size.
- **Reader:**
  - Pages (two columns on wide screens) or scroll layout.
  - Tap left/right or swipe to turn pages; tap the center for controls. Keyboard arrows work too.
  - Page turn animation: slide, fade, or none.
  - Table of contents, position slider, and progress %. Your position is saved automatically.
- **Display (Aa):**
  - Text: font (built-in or your own uploaded `.ttf/.otf/.woff`), size, bold, line / paragraph spacing, first-line indent, letter and word spacing, alignment, hyphenation.
  - Colors: 6 themes (Light, Sepia, Eye care, Gray, Dark, Black), your own text / background / link colors, background image (fill or tile), dim screen, or the book's own colors.
  - **Save current look as theme**, and switch between saved themes.
  - Layout: pages or scroll, two pages on wide screens, top / bottom / left / right margins, gap between pages.
  - Controls: **tap zones** (a 3×3 grid; each zone can turn pages, show the menu, bookmark, start Read aloud or Auto turn, or do nothing), status bar with clock and %, keep screen on.
- **Highlights, underlines, notes, bookmarks:** select text for 5 highlight colors, underline, note, copy, or search. Tap a mark to recolor, edit the note, or delete it. Lists with color filter and jump-to. **Export notes** as Markdown.
- **Search in book** across all chapters, with the hit highlighted on the page.
- **Text replacement:** find → replace rules (match case, whole word, regular expression), for one book or all books, with a live preview. They change what you see and search, never the file.
- **Dictionary (offline, English):** select a word and tap **Define**, or open ⋮ → Dictionary. Pronunciation (IPA and spoken), meanings by part of speech, examples, similar and opposite words. Forms like "studies", "went", or "children" find their base word. Download the whole dictionary (about 23 MB) in Settings to use it in flight mode.
- **Vocabulary:** star a word in the dictionary to save it with the sentence it came from. Review with **flashcards** ("Still learning" / "I know it") and **export as CSV**.
- **Read aloud:** the reader menu (or **Read** on selected text) reads the book with your device's voices, highlights the sentence being read, and turns pages by itself. Pause, speed, and a sleep timer (15–60 minutes). Voice, speed, and pitch in Display › Controls.
- **Auto page turn:** turns the page every few seconds (page mode) or scrolls slowly (scroll mode).
- **Reading statistics:** time read today, in the last 7 days, and in total, your reading streak, a 14-day chart, and your most read books.
- **Reading goals:** minutes per day and books per year, shown as progress rings. Days that reach the goal are green in the chart.
- **Colorful:** shelves, categories, tags, and parts of speech each have their own color, in light and dark mode.
- **Full screen** from the reader menu.
- **Backup & restore** to a `.json` file (library, progress, highlights, notes, bookmarks, themes, rules, uploaded fonts and images, vocabulary, reading statistics), for moving to a new phone. A reminder appears if you haven't backed up in 7 days.
- **Offline:** installable app (PWA). After the first visit it works in flight mode.

## Browser support
| Browser | Folder access |
|---|---|
| Chrome / Edge on PC | Remembers your folders. Books open straight from disk. |
| Chrome on Android | Remembers folders where the browser supports it. Otherwise you pick the folder once per session. |
| Firefox (PC / Android) | Pick the folder (or the files) once per session. Everything else works the same (tested on Firefox 161 for PC). |

Your library (catalog, progress, categories) is always remembered. Only access to the **files** may need a re-pick per session.

## Run locally
```powershell
python -m http.server 4008 --bind 127.0.0.1
```
Open http://localhost:4008.

## Tests
Open http://localhost:4008/tests/. The suites use their own database and never touch your library. Latest results: `docs/test-results.md`.

## Publish on GitHub Pages
1. Create a GitHub repository (for example `web-reader`) and push this folder to the `main` branch.
2. In the repository, open **Settings → Pages**. Choose **Deploy from a branch**, then select `main` and `/ (root)`.
3. After a minute the site is live at `https://<your-username>.github.io/web-reader/`.
4. On your phone, open that link in Chrome, then use **⋮ → Add to Home screen / Install app**. Open it once while online. After that it works offline.
5. In the app, open **⋮ → Settings → Storage protection → Protect**, so the browser won't delete your library when space runs low.

> Only the app code goes to GitHub. **Never put book files in the repository.** A public repo would make them downloadable by anyone.

## Updating the app
After changing any file, bump `VERSION` in `sw.js` (for example `v1` → `v2`) and push. Installed devices show "A new version is available → Update".

## Keeping your data safe
- Your library lives in this browser's storage on each device. Clearing site data or uninstalling the browser deletes it.
- Use **⋮ → Back up library** regularly, and keep the file in Google Drive or on your PC.
- **New phone:**
  1. Install the app and choose **Restore from backup** (Merge or Replace).
  2. Add your book folder. Books are matched automatically, so progress and categories carry over.

## Third-party
- [epub.js](https://github.com/futurepress/epub.js) (BSD-2-Clause) and [JSZip](https://stuk.github.io/jszip/) (MIT). Their licenses are in `vendor/`.
- Dictionary data: [Open English WordNet](https://en-word.net/) 2025, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Converted with `tools/build_dictionary.py`:
  ```powershell
  python -I tools/build_dictionary.py tools/.cache/english-wordnet-2025-json.zip
  ```
  When you rebuild it, bump `CACHE_NAME` in `js/dictionary.js` so installed devices download the new files.
