import { suite, test, assert } from './harness.js';
import {
  buildBookCss, readerSurface, fontStack, customFontAssetId, isDarkColor, DEFAULT_READER_SETTINGS,
} from '../js/reader-style.js';

suite('reader-style');

test('default CSS sets font size and theme colors, keeps publisher font', 'positive', () => {
  const css = buildBookCss(DEFAULT_READER_SETTINGS);
  assert.ok(css.includes('font-size: 100% !important'));
  assert.ok(css.includes('color: #1f1f1f !important'));
  assert.ok(css.includes('background: transparent !important'));
  assert.ok(!css.includes('font-family'));
  assert.ok(!css.includes('line-height'));
});

test('text options produce matching rules', 'positive', () => {
  const css = buildBookCss({
    fontFamily: 'georgia', fontSize: 120, bold: true, lineHeight: 1.6, paragraphSpacing: 0.5, textIndent: 1.5,
    letterSpacing: 0.05, textAlign: 'justify', hyphenate: true,
  });
  ['Georgia', 'font-size: 120%', 'font-weight: 600', 'line-height: 1.6', 'margin-bottom: 0.5em', 'text-indent: 1.5em',
    'letter-spacing: 0.05em', 'text-align: justify', 'hyphens: auto'].forEach((part) => assert.ok(css.includes(part), `missing ${part}`));
});

test('zero spacing values still produce rules when set (not treated as unset)', 'negative', () => {
  const css = buildBookCss({ paragraphSpacing: 0, textIndent: 0 });
  assert.ok(css.includes('margin-bottom: 0em'));
  assert.ok(css.includes('text-indent: 0em'));
});

test('publisher colors leave page colors alone', 'positive', () => {
  const css = buildBookCss({ usePublisherColors: true, textColor: '#ff0000' });
  assert.ok(!css.includes('#ff0000'));
  assert.ok(!css.includes('transparent'));
});

test('custom font adds @font-face only when a URL is available', 'positive', () => {
  assert.ok(buildBookCss({ fontFamily: 'asset:abc' }, { fontUrl: 'blob:x' }).includes('@font-face'));
  assert.ok(!buildBookCss({ fontFamily: 'asset:abc' }).includes('@font-face'));
  assert.equal(customFontAssetId('asset:abc'), 'abc');
});

test('unknown font ids fall back to the publisher font', 'negative', () => {
  assert.equal(fontStack('does-not-exist'), null);
  assert.equal(customFontAssetId('georgia'), null);
  assert.equal(customFontAssetId(undefined), null);
});

test('reader surface exposes colors, margins, image and dim', 'positive', () => {
  const vars = readerSurface({
    backgroundColor: '#000000', marginLeft: 30, backgroundImageId: 'img', backgroundImageMode: 'tile', dim: 0.3,
  }, { backgroundImageUrl: 'blob:img' });
  assert.equal(vars['--reader-bg'], '#000000');
  assert.equal(vars['--reader-margin-left'], '30px');
  assert.equal(vars['--reader-bg-image'], 'url("blob:img")');
  assert.equal(vars['--reader-bg-repeat'], 'repeat');
  assert.equal(vars['--reader-dim'], '0.3');
});

test('background image is off without an image id or URL', 'negative', () => {
  assert.equal(readerSurface({ backgroundImageId: null }, { backgroundImageUrl: 'blob:x' })['--reader-bg-image'], 'none');
  assert.equal(readerSurface({ backgroundImageId: 'img' })['--reader-bg-image'], 'none');
});

test('isDarkColor detects dark and light colors', 'positive', () => {
  assert.ok(isDarkColor('#1b1b1d'));
  assert.ok(!isDarkColor('#f4ecd8'));
});

test('isDarkColor treats invalid input as light', 'negative', () => {
  assert.ok(!isDarkColor('red'));
  assert.ok(!isDarkColor(''));
  assert.ok(!isDarkColor(null));
});

test('half-percent font sizes reach the book', 'positive', () => {
  assert.ok(buildBookCss({ fontSize: 100.5 }).includes('font-size: 100.5% !important'));
});

test('page mode removes epub.js top/bottom padding, scroll mode its side padding', 'positive', () => {
  const paged = buildBookCss({ flow: 'paginated' });
  assert.ok(paged.includes('padding-top: 0 !important; padding-bottom: 0 !important'));
  assert.ok(!paged.includes('padding-left: 0'));
  const scrolled = buildBookCss({ flow: 'scrolled' });
  assert.ok(scrolled.includes('padding-left: 0 !important; padding-right: 0 !important'));
  assert.ok(!scrolled.includes('padding-top: 0'));
});

test('page mode stage reaches past the margins by half the page gap', 'positive', () => {
  assert.equal(readerSurface({ flow: 'paginated', pageGap: 40 })['--reader-edge-gap'], '20px');
  assert.equal(readerSurface({ flow: 'paginated', pageGap: 0 })['--reader-edge-gap'], '0px');
});

test('scroll mode has no edge gap, whatever the page gap', 'negative', () => {
  assert.equal(readerSurface({ flow: 'scrolled', pageGap: 80 })['--reader-edge-gap'], '0px');
});
