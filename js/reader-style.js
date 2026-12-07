// Reader appearance: defaults, built-in themes, fonts, and the CSS injected into
// book pages. Pure functions only (no DOM), so they are unit-tested.

export const BUILTIN_THEMES = [
  { id: 'light', name: 'Light', textColor: '#1f1f1f', backgroundColor: '#ffffff', linkColor: '#2856a6' },
  { id: 'sepia', name: 'Sepia', textColor: '#5b4636', backgroundColor: '#f4ecd8', linkColor: '#8a4b16' },
  { id: 'green', name: 'Eye care', textColor: '#233a26', backgroundColor: '#cfe8d0', linkColor: '#1d5b8f' },
  { id: 'gray', name: 'Gray', textColor: '#262626', backgroundColor: '#d9d9d6', linkColor: '#2a4f8f' },
  { id: 'dark', name: 'Dark', textColor: '#d4d4d4', backgroundColor: '#1b1b1d', linkColor: '#8ab4f8' },
  { id: 'black', name: 'Black', textColor: '#b8b8b8', backgroundColor: '#000000', linkColor: '#8ab4f8' },
];

export const FONT_FAMILIES = [
  { id: 'publisher', name: 'Publisher default', stack: null },
  { id: 'georgia', name: 'Georgia', stack: 'Georgia, "Noto Serif", serif' },
  { id: 'serif', name: 'Times', stack: '"Times New Roman", Times, "Noto Serif", serif' },
  { id: 'palatino', name: 'Palatino', stack: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
  { id: 'sans', name: 'Sans-serif', stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: 'verdana', name: 'Verdana', stack: 'Verdana, Geneva, "DejaVu Sans", sans-serif' },
  { id: 'mono', name: 'Monospace', stack: 'ui-monospace, "Cascadia Mono", Consolas, "Roboto Mono", monospace' },
];

export const HIGHLIGHT_COLORS = [
  { id: 'yellow', name: 'Yellow', value: '#ffd54f' },
  { id: 'green', name: 'Green', value: '#81c784' },
  { id: 'blue', name: 'Blue', value: '#64b5f6' },
  { id: 'pink', name: 'Pink', value: '#f48fb1' },
  { id: 'purple', name: 'Purple', value: '#b39ddb' },
];

export const CUSTOM_FONT_PREFIX = 'asset:';
const CUSTOM_FONT_FAMILY = 'WebReaderCustomFont';

export const DEFAULT_READER_SETTINGS = {
  // Text
  fontFamily: 'publisher', // FONT_FAMILIES id or `asset:<id>`
  fontSize: 100, // %
  bold: false,
  lineHeight: null, // null = publisher, else multiplier
  paragraphSpacing: null, // em below each paragraph
  textIndent: null, // em
  letterSpacing: 0, // em
  wordSpacing: 0, // em
  textAlign: 'publisher', // 'publisher' | 'left' | 'justify'
  hyphenate: false,
  // Colors
  themeId: 'light',
  textColor: '#1f1f1f',
  backgroundColor: '#ffffff',
  linkColor: '#2856a6',
  usePublisherColors: false,
  backgroundImageId: null,
  backgroundImageMode: 'cover', // 'cover' | 'tile'
  dim: 0, // 0–0.8 black overlay
  // Layout
  flow: 'paginated', // 'paginated' | 'scrolled'
  twoPages: true, // two pages side by side on wide screens
  // Margins are the real distance from the screen edge to the text (see readerSurface).
  marginTop: 40,
  marginBottom: 48,
  marginLeft: 36,
  marginRight: 36,
  pageGap: 40, // px between the two pages on wide screens
  // Controls
  tapMode: 'sides', // 'sides' (left = back, right = next) | 'next' (both sides = next); seeds the tap zones
  tapZones: null, // 9 action ids (see reader-tap-zones.js); null = derived from tapMode
  pageAnimation: 'slide', // 'none' | 'slide' | 'fade' (page mode)
  showStatusBar: true,
  keepAwake: false,
  // Read aloud (text-to-speech)
  speechVoice: null, // voice name; null = device default
  speechRate: 1, // 0.5–2
  speechPitch: 1, // 0.5–2
  // Auto page turn
  autoTurnSeconds: 30, // paginated: seconds per page
  autoScrollSpeed: 30, // scrolled: pixels per second
};

// Fields that a saved custom theme remembers.
export const THEME_KEYS = [
  'fontFamily', 'fontSize', 'bold', 'lineHeight', 'paragraphSpacing', 'textIndent', 'letterSpacing', 'wordSpacing',
  'textAlign', 'hyphenate', 'textColor', 'backgroundColor', 'linkColor', 'usePublisherColors', 'backgroundImageId',
  'backgroundImageMode', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'pageGap',
];

// Settings that need epub.js to re-create the rendition instead of just re-styling.
export const RENDITION_KEYS = ['flow', 'twoPages', 'pageGap'];

export const customFontAssetId = (fontFamily) => (fontFamily?.startsWith(CUSTOM_FONT_PREFIX)
  ? fontFamily.slice(CUSTOM_FONT_PREFIX.length) : null);

export function fontStack(fontFamily) {
  if (customFontAssetId(fontFamily)) return `"${CUSTOM_FONT_FAMILY}", serif`;
  return FONT_FAMILIES.find((font) => font.id === fontFamily)?.stack || null;
}

const em = (value) => `${Number(value).toFixed(2).replace(/\.?0+$/, '')}em`;

/**
 * CSS injected into every book page.
 * @param settings  reader settings
 * @param fontUrl   object URL of the uploaded font (when fontFamily is a custom font)
 */
export function buildBookCss(settings, { fontUrl = null } = {}) {
  const s = { ...DEFAULT_READER_SETTINGS, ...settings };
  const css = [];
  const stack = fontStack(s.fontFamily);

  if (customFontAssetId(s.fontFamily) && fontUrl) {
    css.push(`@font-face { font-family: "${CUSTOM_FONT_FAMILY}"; src: url("${fontUrl}"); font-display: swap; }`);
  }

  const body = [`font-size: ${s.fontSize}% !important`, '-webkit-text-size-adjust: none'];
  if (stack) body.push(`font-family: ${stack} !important`);
  if (s.bold) body.push('font-weight: 600 !important');
  if (s.letterSpacing) body.push(`letter-spacing: ${em(s.letterSpacing)} !important`);
  if (s.wordSpacing) body.push(`word-spacing: ${em(s.wordSpacing)} !important`);
  css.push(`body { ${body.join('; ')}; }`);

  const inherit = [];
  if (stack) inherit.push('font-family: inherit !important');
  if (s.bold) inherit.push('font-weight: inherit !important');
  if (s.letterSpacing) inherit.push('letter-spacing: inherit !important');
  if (s.wordSpacing) inherit.push('word-spacing: inherit !important');
  if (inherit.length) css.push(`body *:not(pre):not(code):not(kbd):not(samp) { ${inherit.join('; ')}; }`);

  if (s.lineHeight) css.push(`body, body * { line-height: ${s.lineHeight} !important; }`);
  if (s.paragraphSpacing != null) css.push(`p { margin-top: 0 !important; margin-bottom: ${em(s.paragraphSpacing)} !important; }`);
  if (s.textIndent != null) css.push(`p { text-indent: ${em(s.textIndent)} !important; }`);
  if (s.textAlign !== 'publisher') css.push(`body, p, div, li, blockquote { text-align: ${s.textAlign} !important; }`);
  if (s.hyphenate) css.push('body, p { hyphens: auto !important; -webkit-hyphens: auto !important; }');

  if (!s.usePublisherColors) {
    // The page itself is transparent; the reader behind it paints the color/image.
    css.push('html, body { background: transparent !important; }');
    css.push(`body { color: ${s.textColor} !important; }`);
    css.push('body * { color: inherit !important; background-color: transparent !important; border-color: currentColor; }');
    css.push(`a, a * { color: ${s.linkColor} !important; }`);
  }
  css.push(withoutEpubPadding(s.flow));
  css.push('img, svg, video { max-width: 100% !important; }');
  // Sentence being read aloud (js/reader-tts.js). Dark text on yellow stays readable on every theme.
  css.push(`::highlight(wr-tts) { background-color: ${HIGHLIGHT_COLORS[0].value}; color: #1f1f1f; }`);
  return css.join('\n');
}

// epub.js pads the page body on its own, on top of the user's margins: 20px top and bottom
// in page mode, and 1/12 of the width on each side in scroll mode. Those are plain inline
// styles, so an !important rule wins and the margin settings become the real margins.
// (The left/right padding in page mode is half the page gap, set as !important inline;
// epub.js needs it to line up the columns, so readerSurface shifts the stage instead.)
function withoutEpubPadding(flow) {
  return flow === 'scrolled'
    ? 'body { padding-left: 0 !important; padding-right: 0 !important; }'
    : 'body { padding-top: 0 !important; padding-bottom: 0 !important; }';
}

// Inline style values for the reader container (around the book pages).
export function readerSurface(settings, { backgroundImageUrl = null } = {}) {
  const s = { ...DEFAULT_READER_SETTINGS, ...settings };
  const usesImage = Boolean(backgroundImageUrl && s.backgroundImageId);
  return {
    '--reader-bg': s.usePublisherColors ? '#ffffff' : s.backgroundColor,
    '--reader-text': s.usePublisherColors ? '#1f1f1f' : s.textColor,
    '--reader-bg-image': usesImage ? `url("${backgroundImageUrl}")` : 'none',
    '--reader-bg-size': s.backgroundImageMode === 'tile' ? 'auto' : 'cover',
    '--reader-bg-repeat': s.backgroundImageMode === 'tile' ? 'repeat' : 'no-repeat',
    '--reader-margin-top': `${s.marginTop}px`,
    '--reader-margin-bottom': `${s.marginBottom}px`,
    '--reader-margin-left': `${s.marginLeft}px`,
    '--reader-margin-right': `${s.marginRight}px`,
    // Page mode keeps half the page gap as padding at the outer edges too; the stage
    // reaches past the margins by that much, so the text starts exactly at the margin.
    '--reader-edge-gap': `${s.flow === 'paginated' ? s.pageGap / 2 : 0}px`,
    '--reader-dim': String(s.dim),
  };
}

// Light or dark text on a background color (for reader chrome contrast).
export function isDarkColor(hex) {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex || '')?.[1];
  if (!value) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
}
