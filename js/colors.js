// Accent colors for shelves, categories, tags, and charts. Pure (no DOM).
// Each palette id has CSS tokens in css/app.css: --c-<id> (strong) and --c-<id>-soft (tint),
// tuned for both light and dark mode. Elements use them through `toneStyle(id)`.

export const PALETTE = ['blue', 'teal', 'green', 'lime', 'amber', 'orange', 'red', 'pink', 'violet', 'indigo'];

// Fixed colors for the built-in shelves, so they never change between sessions.
export const SHELF_TONES = {
  all: 'indigo',
  reading: 'blue',
  unread: 'amber',
  finished: 'green',
  missing: 'red',
  fav: 'pink',
  noCategory: 'teal',
};

// Part of speech (dictionary label) -> color, used by the dictionary and the vocabulary list.
const POS_TONES = {
  noun: 'blue', verb: 'green', adjective: 'violet', adverb: 'orange',
};
export const posTone = (label) => POS_TONES[label] || 'teal';

// Same name -> same color, every time (simple string hash).
export function colorForName(name) {
  let hash = 0;
  const text = String(name || '');
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

// Inline style that sets the --tone variables used by `.toned` CSS rules.
export const toneStyle = (id) => `--tone:var(--c-${id});--tone-soft:var(--c-${id}-soft)`;
