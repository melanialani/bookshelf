// Reader display panel: Text, Colors, Layout, Controls tabs.

import { state } from './state.js';
import {
  h, stepper, segmented, switchControl, colorInput, fieldRow, tabs, toast, confirmDialog, promptDialog,
} from './ui.js';
import { icon } from './icons.js';
import { formatPercent, formatDecimal, formatNumber } from './format.js';
import {
  FONT_FAMILIES, CUSTOM_FONT_PREFIX, customFontAssetId,
} from './reader-style.js';
import {
  allThemes, themePatch, saveCustomTheme, deleteCustomTheme, referencedImageIds,
} from './themes.js';
import {
  FONT_TYPES, IMAGE_TYPES, saveAsset, listAssets, deleteAsset,
} from './assets.js';
import { pickFilesWithInput } from './sources.js';
import { supportsWakeLock } from './reader-device.js';
import { TAP_ACTIONS, tapZonesOf } from './reader-tap-zones.js';
import { PAGE_ANIMATIONS } from './reader-page-turn.js';
import {
  supportsSpeech, loadVoices, speak, stopSpeaking, speechOptions,
} from './tts.js';

const UPLOAD_FONT = '__upload';
let panelTabs = null;
let activeTab = 'text';

const settings = () => state.settings.reader;
const em = (value) => `${formatDecimal(value)} em`;
const px = (value) => `${formatNumber(value)} px`;

async function uploadAsset(kind) {
  const [file] = await pickFilesWithInput({ multiple: false, accept: kind === 'font' ? FONT_TYPES : IMAGE_TYPES });
  if (!file) return null;
  try {
    return await saveAsset(file, kind);
  } catch (error) {
    toast(error.message, { duration: 6000 });
    return null;
  }
}

// ---------- Text ----------

function fontPicker(api) {
  const select = h('select', { class: 'input input-compact', 'aria-label': 'Font' });
  const removeButton = h('button', { class: 'link', type: 'button', hidden: true }, 'Remove this font');
  const fill = async () => {
    const fonts = await listAssets('font');
    select.replaceChildren(
      ...FONT_FAMILIES.map((font) => h('option', { value: font.id }, font.name)),
      ...fonts.map((font) => h('option', { value: `${CUSTOM_FONT_PREFIX}${font.id}` }, `${font.name} (uploaded)`)),
      h('option', { value: UPLOAD_FONT }, 'Upload font…'),
    );
    select.value = settings().fontFamily;
    if (select.value !== settings().fontFamily) select.value = 'publisher';
    removeButton.hidden = !customFontAssetId(select.value);
  };
  select.addEventListener('change', async () => {
    if (select.value === UPLOAD_FONT) {
      const asset = await uploadAsset('font');
      if (asset) await api.updateSettings({ fontFamily: `${CUSTOM_FONT_PREFIX}${asset.id}` });
      await fill();
      return;
    }
    removeButton.hidden = !customFontAssetId(select.value);
    await api.updateSettings({ fontFamily: select.value });
  });
  removeButton.addEventListener('click', async () => {
    const id = customFontAssetId(select.value);
    const confirmed = await confirmDialog({ title: 'Remove font', message: 'Remove this uploaded font from the app?' });
    if (!confirmed) return;
    await api.updateSettings({ fontFamily: 'publisher' });
    await deleteAsset(id);
    await fill();
  });
  fill();
  return h('div', { class: 'font-picker' }, select, removeButton);
}

function textTab(api) {
  const s = settings();
  const set = (key) => (value) => api.updateSettings({ [key]: value });
  return h('div', { class: 'settings-list' },
    fieldRow('Font', fontPicker(api)),
    fieldRow('Size', stepper({
      value: s.fontSize, min: 60, max: 240, step: 10, label: 'font size', format: (v) => formatPercent(v / 100), onChange: set('fontSize'),
    })),
    fieldRow('Bold text', switchControl({ checked: s.bold, label: 'Bold text', onChange: set('bold') })),
    fieldRow('Line spacing', stepper({
      value: s.lineHeight, min: 1, max: 3, step: 0.1, startAt: 1.5, allowDefault: true, label: 'line spacing', format: (v) => formatDecimal(v, 1), onChange: set('lineHeight'),
    })),
    fieldRow('Paragraph spacing', stepper({
      value: s.paragraphSpacing, min: 0, max: 3, step: 0.25, startAt: 0.5, allowDefault: true, label: 'paragraph spacing', format: em, onChange: set('paragraphSpacing'),
    })),
    fieldRow('First-line indent', stepper({
      value: s.textIndent, min: 0, max: 4, step: 0.5, startAt: 1.5, allowDefault: true, label: 'indent', format: em, onChange: set('textIndent'),
    })),
    fieldRow('Letter spacing', stepper({
      value: s.letterSpacing, min: -0.05, max: 0.3, step: 0.01, label: 'letter spacing', format: em, onChange: set('letterSpacing'),
    })),
    fieldRow('Word spacing', stepper({
      value: s.wordSpacing, min: 0, max: 1, step: 0.05, label: 'word spacing', format: em, onChange: set('wordSpacing'),
    })),
    fieldRow('Alignment', segmented([['publisher', 'Default'], ['left', 'Left'], ['justify', 'Justify']], s.textAlign, set('textAlign'))),
    fieldRow('Hyphenation', switchControl({ checked: s.hyphenate, label: 'Hyphenation', onChange: set('hyphenate') }), 'Splits long words at line ends (needs the book language).'));
}

// ---------- Colors ----------

function themeSwatch(api, theme) {
  const isActive = settings().themeId === theme.id;
  const swatch = h('div', { class: `theme-swatch-wrap ${isActive ? 'active' : ''}` },
    h('button', {
      class: 'theme-swatch',
      type: 'button',
      title: theme.name,
      'aria-label': `Theme ${theme.name}`,
      style: `background:${theme.backgroundColor};color:${theme.textColor}`,
      onclick: async () => {
        await api.updateSettings(themePatch(theme));
        panelTabs.render();
      },
    }, 'Aa'),
    h('span', { class: 'theme-name' }, theme.name));
  if (!theme.builtin) {
    swatch.append(h('button', {
      class: 'theme-delete',
      type: 'button',
      'aria-label': `Delete theme ${theme.name}`,
      onclick: async () => {
        const confirmed = await confirmDialog({ title: 'Delete theme', message: `Delete the theme “${theme.name}”?` });
        if (!confirmed) return;
        await deleteCustomTheme(theme.id);
        panelTabs.render();
      },
    }, icon('x', 12)));
  }
  return swatch;
}

function backgroundImageControls(api) {
  const s = settings();
  const upload = async () => {
    const asset = await uploadAsset('image');
    if (!asset) return;
    await api.updateSettings({ backgroundImageId: asset.id, themeId: null });
    panelTabs.render();
  };
  const remove = async () => {
    const id = s.backgroundImageId;
    await api.updateSettings({ backgroundImageId: null, themeId: null });
    if (!referencedImageIds(settings(), state.settings.customThemes || []).has(id)) await deleteAsset(id);
    panelTabs.render();
  };
  return h('div', { class: 'button-row' },
    h('button', { class: 'btn small', type: 'button', onclick: upload }, icon('image', 16), s.backgroundImageId ? 'Change' : 'Choose image'),
    s.backgroundImageId ? h('button', { class: 'btn small', type: 'button', onclick: remove }, icon('trash', 16), 'Remove') : null);
}

function colorsTab(api) {
  const s = settings();
  const setColor = (key) => async (value) => {
    await api.updateSettings({ [key]: value, themeId: null });
    panelTabs.render();
  };
  return h('div', { class: 'settings-list' },
    h('div', { class: 'theme-grid' }, allThemes(state.settings.customThemes).map((theme) => themeSwatch(api, theme))),
    h('button', {
      class: 'btn small save-theme',
      type: 'button',
      onclick: async () => {
        const name = await promptDialog({ title: 'Save as theme', label: 'Theme name', confirmLabel: 'Save theme', placeholder: 'e.g. Night reading' });
        if (!name) return;
        await saveCustomTheme(name);
        panelTabs.render();
        toast(`Theme “${name}” saved. It keeps colors, background, font, spacing, and margins.`);
      },
    }, icon('plus', 16), 'Save current look as theme'),
    fieldRow('Text color', colorInput({ value: s.textColor, label: 'Text color', onChange: setColor('textColor') })),
    fieldRow('Background color', colorInput({ value: s.backgroundColor, label: 'Background color', onChange: setColor('backgroundColor') })),
    fieldRow('Link color', colorInput({ value: s.linkColor, label: 'Link color', onChange: setColor('linkColor') })),
    fieldRow('Background image', backgroundImageControls(api)),
    s.backgroundImageId ? fieldRow('Image fit', segmented([['cover', 'Fill'], ['tile', 'Tile']], s.backgroundImageMode,
      (value) => api.updateSettings({ backgroundImageMode: value }))) : null,
    fieldRow('Use the book’s own colors', switchControl({
      checked: s.usePublisherColors, label: 'Use the book’s own colors', onChange: (value) => api.updateSettings({ usePublisherColors: value }),
    }), 'Ignores the colors above and shows the publisher’s styling.'),
    fieldRow('Dim screen', stepper({
      value: Math.round(s.dim * 100), min: 0, max: 80, step: 10, label: 'dimming', format: (v) => formatPercent(v / 100), onChange: (value) => api.updateSettings({ dim: value / 100 }),
    }), 'Darkens the page on top of your screen brightness.'));
}

// ---------- Layout ----------

function layoutTab(api) {
  const s = settings();
  const set = (key) => (value) => api.updateSettings({ [key]: value });
  const margin = (key, label) => fieldRow(label, stepper({
    value: s[key], min: 0, max: 120, step: 4, label, format: px, onChange: set(key),
  }));
  return h('div', { class: 'settings-list' },
    fieldRow('Page mode', segmented([['paginated', 'Pages'], ['scrolled', 'Scroll']], s.flow, set('flow'))),
    fieldRow('Page turn animation', segmented(PAGE_ANIMATIONS, s.pageAnimation, set('pageAnimation')),
      'Page mode only. Off when your device is set to reduce motion.'),
    fieldRow('Two pages on wide screens', switchControl({ checked: s.twoPages, label: 'Two pages on wide screens', onChange: set('twoPages') })),
    h('div', { class: 'settings-subheading' }, 'Margins (space around the text)'),
    margin('marginTop', 'Top'),
    margin('marginBottom', 'Bottom'),
    margin('marginLeft', 'Left'),
    margin('marginRight', 'Right'),
    fieldRow('Gap between pages', stepper({
      value: s.pageGap, min: 0, max: 160, step: 8, label: 'page gap', format: px, onChange: set('pageGap'),
    }), 'Inner padding between the two pages, or around the text column.'));
}

// ---------- Controls ----------

function controlsTab(api) {
  const s = settings();
  const set = (key) => (value) => api.updateSettings({ [key]: value });
  return h('div', { class: 'settings-list' },
    tapZoneSettings(api),
    fieldRow('Status bar', switchControl({ checked: s.showStatusBar, label: 'Status bar', onChange: set('showStatusBar') }), 'Chapter, clock, and progress at the bottom.'),
    fieldRow('Keep screen on', switchControl({ checked: s.keepAwake, label: 'Keep screen on', onChange: set('keepAwake') }),
      supportsWakeLock() ? 'The screen won’t turn off while a book is open.' : 'Not supported by this browser.'),
    supportsSpeech ? readAloudSettings(api) : null,
    h('div', { class: 'settings-subheading' }, 'Auto page turn'),
    fieldRow('Page mode', stepper({
      value: s.autoTurnSeconds, min: 5, max: 300, step: 5, label: 'seconds per page', format: (value) => `${formatNumber(value)} s`, onChange: set('autoTurnSeconds'),
    }), 'Seconds per page.'),
    fieldRow('Scroll mode', stepper({
      value: s.autoScrollSpeed, min: 5, max: 200, step: 5, label: 'scroll speed', format: px, onChange: set('autoScrollSpeed'),
    }), 'Pixels per second.'));
}

// 3×3 grid of dropdowns laid out like the page: each sets what tapping that part of the page does.
function tapZoneSettings(api) {
  const actions = TAP_ACTIONS.filter(([id]) => id !== 'readAloud' || supportsSpeech);
  const selects = tapZonesOf(settings()).map((actionId, zone) => {
    const select = h('select', { class: 'input input-compact', 'aria-label': `Tap zone ${zone + 1}` },
      actions.map(([id, label]) => h('option', { value: id }, label)));
    select.value = actionId;
    select.addEventListener('change', () => {
      const zones = [...tapZonesOf(settings())];
      zones[zone] = select.value;
      api.updateSettings({ tapZones: zones });
    });
    return select;
  });
  const reset = h('button', {
    class: 'link',
    type: 'button',
    onclick: async () => {
      await api.updateSettings({ tapZones: null });
      tapZonesOf(settings()).forEach((actionId, zone) => { selects[zone].value = actionId; });
    },
  }, 'Reset');
  return [
    h('div', { class: 'settings-subheading tap-zones-heading' }, 'Tap zones', reset),
    h('div', { class: 'tap-zones', role: 'group', 'aria-label': 'Tap zones' }, selects),
    h('p', { class: 'hint' }, 'What tapping each part of the page does in page mode. In scroll mode a tap shows the menu.'),
  ];
}

// Voice, speed, and pitch for Read aloud and dictionary pronunciation.
function readAloudSettings(api) {
  const s = settings();
  const set = (key) => (value) => api.updateSettings({ [key]: value });
  const voiceSelect = h('select', { class: 'input input-compact voice-select', 'aria-label': 'Voice' },
    h('option', { value: '' }, 'Device default'));
  voiceSelect.addEventListener('change', () => api.updateSettings({ speechVoice: voiceSelect.value || null }));
  loadVoices().then((voices) => {
    voiceSelect.append(...voices.map((voice) => h('option', { value: voice.name }, `${voice.name} (${voice.lang})`)));
    voiceSelect.value = s.speechVoice || '';
    if (voiceSelect.value !== (s.speechVoice || '')) voiceSelect.value = ''; // saved voice no longer on this device
  });
  const times = (value) => `${formatDecimal(value)}×`;
  const testButton = h('button', {
    class: 'btn small',
    type: 'button',
    onclick: () => {
      stopSpeaking();
      speak('This is how the book will sound.', speechOptions(settings()));
    },
  }, icon('volume', 16), 'Test');
  return [
    h('div', { class: 'settings-subheading' }, 'Read aloud'),
    fieldRow('Voice', voiceSelect),
    fieldRow('Speed', stepper({
      value: s.speechRate, min: 0.5, max: 2, step: 0.25, label: 'speed', format: times, onChange: set('speechRate'),
    })),
    fieldRow('Pitch', stepper({
      value: s.speechPitch, min: 0.5, max: 2, step: 0.1, label: 'pitch', format: times, onChange: set('speechPitch'),
    })),
    fieldRow('Try it', testButton, 'Voices come from your device. Install more in the system’s text-to-speech settings.'),
  ];
}

export function renderDisplaySettings(api) {
  panelTabs = tabs([
    { id: 'text', label: 'Text', render: () => textTab(api) },
    { id: 'colors', label: 'Colors', render: () => colorsTab(api) },
    { id: 'layout', label: 'Layout', render: () => layoutTab(api) },
    { id: 'controls', label: 'Controls', render: () => controlsTab(api) },
  ], { active: activeTab, onChange: (id) => { activeTab = id; } });
  return panelTabs.root;
}
