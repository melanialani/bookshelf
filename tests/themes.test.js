import { suite, test, assert } from './harness.js';
import {
  themeSnapshot, themePatch, allThemes, referencedImageIds, saveCustomTheme, deleteCustomTheme,
} from '../js/themes.js';
import { saveAsset, listAssets, validateAssetFile } from '../js/assets.js';
import { state } from '../js/state.js';
import { THEME_KEYS } from '../js/reader-style.js';

suite('themes & assets');

const pngFile = (name = 'paper.png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' });

test('snapshot keeps exactly the theme keys', 'positive', () => {
  const snapshot = themeSnapshot({ ...state.settings.reader, flow: 'scrolled' });
  assert.deepEqual(Object.keys(snapshot), THEME_KEYS);
  assert.ok(!('flow' in snapshot));
});

test('built-in theme patch clears the background image', 'positive', () => {
  const sepia = allThemes().find((theme) => theme.id === 'sepia');
  const patch = themePatch(sepia);
  assert.equal(patch.backgroundColor, '#f4ecd8');
  assert.equal(patch.backgroundImageId, null);
  assert.equal(patch.usePublisherColors, false);
});

test('save, apply and delete a custom theme', 'positive', async () => {
  await state.setReaderSettings({ fontSize: 130, backgroundColor: '#123456' });
  const theme = await saveCustomTheme('Night owl');
  assert.equal(state.settings.reader.themeId, theme.id);
  assert.equal(allThemes(state.settings.customThemes).at(-1).backgroundColor, '#123456');
  await state.setReaderSettings({ fontSize: 100 });
  await state.setReaderSettings(themePatch(allThemes(state.settings.customThemes).at(-1)));
  assert.equal(state.settings.reader.fontSize, 130);
  await deleteCustomTheme(theme.id);
  assert.equal(state.settings.customThemes.length, 0);
});

test('deleting a theme keeps a background image still in use', 'negative', async () => {
  const asset = await saveAsset(pngFile(), 'image');
  await state.setReaderSettings({ backgroundImageId: asset.id });
  const theme = await saveCustomTheme('Paper');
  await deleteCustomTheme(theme.id);
  assert.equal((await listAssets('image')).length, 1, 'image still used by current settings');
  assert.ok(referencedImageIds(state.settings.reader, []).has(asset.id));
});

test('deleting a theme removes an image nobody uses anymore', 'positive', async () => {
  const asset = await saveAsset(pngFile(), 'image');
  await state.setReaderSettings({ backgroundImageId: asset.id });
  const theme = await saveCustomTheme('Paper');
  await state.setReaderSettings({ backgroundImageId: null });
  await deleteCustomTheme(theme.id);
  assert.equal((await listAssets('image')).length, 0);
});

test('deleting an unknown theme does nothing', 'negative', async () => {
  await deleteCustomTheme('missing');
  assert.equal(state.settings.customThemes.length, 0);
});

test('asset validation accepts fonts and images', 'positive', () => {
  assert.equal(validateAssetFile(new File(['x'], 'Literata.ttf'), 'font'), null);
  assert.equal(validateAssetFile(pngFile(), 'image'), null);
});

test('asset validation rejects wrong types, missing and oversized files', 'negative', async () => {
  assert.ok(/font file/.test(validateAssetFile(new File(['x'], 'notes.txt'), 'font')));
  assert.ok(/image file/.test(validateAssetFile(new File(['x'], 'a.png', { type: 'text/plain' }), 'image')));
  assert.equal(validateAssetFile(null, 'image'), 'No file selected.');
  const big = new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
  assert.ok(/8 MB/.test(validateAssetFile(big, 'image')));
  await assert.rejects(() => saveAsset(big, 'image'), /8 MB/);
});
