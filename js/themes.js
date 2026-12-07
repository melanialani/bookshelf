// Reader themes: built-in color themes and user-saved themes (full appearance snapshot).

import { state, uid } from './state.js';
import { BUILTIN_THEMES, THEME_KEYS } from './reader-style.js';
import { deleteAsset } from './assets.js';

// ---------- Pure ----------

export function themeSnapshot(readerSettings) {
  return Object.fromEntries(THEME_KEYS.map((key) => [key, readerSettings[key]]));
}

// Reader-settings patch that applies a theme.
export function themePatch(theme) {
  if (theme.builtin) {
    return {
      themeId: theme.id,
      textColor: theme.textColor,
      backgroundColor: theme.backgroundColor,
      linkColor: theme.linkColor,
      backgroundImageId: null,
      usePublisherColors: false,
    };
  }
  return { ...theme.values, themeId: theme.id };
}

export function allThemes(customThemes = []) {
  return [
    ...BUILTIN_THEMES.map((theme) => ({ ...theme, builtin: true })),
    ...customThemes.map((theme) => ({
      ...theme,
      builtin: false,
      textColor: theme.values.textColor,
      backgroundColor: theme.values.backgroundColor,
    })),
  ];
}

// Image asset ids still referenced by settings or other themes.
export function referencedImageIds(readerSettings, customThemes) {
  return new Set([readerSettings.backgroundImageId, ...customThemes.map((theme) => theme.values.backgroundImageId)].filter(Boolean));
}

// ---------- State ----------

export async function saveCustomTheme(name) {
  const theme = { id: uid(), name, values: themeSnapshot(state.settings.reader), createdAt: Date.now() };
  await state.setSettings({ customThemes: [...(state.settings.customThemes || []), theme] });
  await state.setReaderSettings({ themeId: theme.id });
  return theme;
}

export async function deleteCustomTheme(id) {
  const themes = state.settings.customThemes || [];
  const theme = themes.find((item) => item.id === id);
  if (!theme) return;
  const remaining = themes.filter((item) => item.id !== id);
  await state.setSettings({ customThemes: remaining });
  const imageId = theme.values.backgroundImageId;
  if (imageId && !referencedImageIds(state.settings.reader, remaining).has(imageId)) await deleteAsset(imageId);
}
