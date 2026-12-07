---
paths:
  - "css/**"
  - "index.html"
  - "js/ui.js"
  - "js/reader-style.js"
  - "js/reader-settings.js"
  - "js/colors.js"
  - "js/*-view.js"
---

# Styling

## Colors
- Use only the tokens in `css/app.css` `:root` (`--bg`, `--surface`, `--surface-2`, `--text`, `--text-muted`, `--border`, `--accent`, …). They switch with `prefers-color-scheme`.
- No hard-coded colors such as `#fff` or `white` for backgrounds or text that sit on themed surfaces. Text on a solid accent button may use the accent's text token.
- Keep text contrast at least 4.5:1 in both light and dark.
- Accent colors: the palette tokens `--c-<id>` / `--c-<id>-soft` (ids in `js/colors.js`), applied with `toneStyle(id)` and the `.toned` class. Fixed meanings live in `colors.js` (`SHELF_TONES`, `posTone`, `categoryTone` in categories.js); don't pick colors ad hoc.
- Reader panels remap the tokens to the reader colors in `.reader-panel`, so shared controls follow the book theme. Don't style controls with reader colors directly.

## Components
- Reuse the shared controls in `js/ui.js` (`fieldRow`, `stepper`, `segmented`, `switchControl`, `colorInput`, `tabs`, dialogs) instead of new markup.
- Numbers are right-aligned and formatted with `js/format.js` (`id-ID`).
- On narrow screens, rows wrap only when the control doesn't fit.
