---
paths:
  - "js/reader*.js"
  - "js/replace-panel.js"
  - "js/annotations.js"
---

# Reader (epub.js quirks — don't revert)

- **Jumps to a CFI** go through `displayAt()` / `api.display()`. epub.js lands one spread early when it enters a section that isn't loaded yet. Never call `rendition.display(cfi)` directly.
- **Annotation class names:** a single token only (`wr-highlight`, `wr-underline`, `wr-search-hit`). A class with a space throws and the mark is never drawn.
- **Mark clicks:** epub.js proxies clicks to marks after our tap handler runs, so taps resolve in a `setTimeout`. A tap claimed by a mark must not also close its popover (`consumeTap`). Anchor popovers to the mark's own rect, not the event coordinates (those are iframe coordinates).
- **Book page is transparent.** The reader container paints the color and background image. `.reader-stage` keeps `color-scheme: light`; otherwise Chrome paints the iframe white in dark mode.
- **Content hook order:** apply replacement rules (text nodes only), then inject CSS, then attach gestures. Search applies the same rules.
- **Settings changes:** keys in `RENDITION_KEYS` recreate the rendition, repaint-only keys skip relayout, and everything else relayouts and keeps the position.
- **`relocated` can lag** (it fires on an animation frame, later in a background tab). For "where am I now" use `rendition.currentLocation()` (fall back to `session.lastLocation` when it has no `start`, e.g. mid-scroll). `api.nextPage()` already works this way.
- **`rendition.off(event, undefined)` throws** inside epub.js. Only call `off` with a handler you registered.
- **Scroll mode re-creates chapter documents** while scrolling. Track positions by section index (and sentence index), not by `Document` object.
- **Page turns** go through `turn(direction)`: it awaits epub.js, checks `currentLocation()` moved, and only then plays the animation. Don't call `rendition.next()/prev()` directly from new code.
- **Tap zones** apply in page mode only (scroll mode: a tap toggles the menu). Actions live in `TAP_HANDLERS` in `reader.js`; ids in `reader-tap-zones.js`.
- **Floating toolbar:** Read aloud and Auto page turn share one slot (`api.startMode` / `api.endMode`). Starting one ends the other; closing the book or a layout change ends both.
- **epub.js page padding:** epub.js pads the page body itself (page mode: 20px top/bottom and half the page gap left/right; scroll mode: 1/12 of the width per side). `buildBookCss` removes what it can and `--reader-edge-gap` shifts the stage by the rest, so margin settings are the real distance to the text. Keep both when touching margins or the gap.
