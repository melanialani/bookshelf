// App settings: covers, storage protection, backup.

import * as db from './db.js';
import { state } from './state.js';
import { supportsFolderHandles } from './sources.js';
import {
  h, openModal, confirmDialog, toast, fieldRow, switchControl, openProgress,
} from './ui.js';
import { icon } from './icons.js';
import {
  formatBytes, formatNumber, formatDateTime, formatPercent,
} from './format.js';
import {
  isStoragePersistent, ensurePersistentStorage, getStorageEstimate, getBackupStatus,
} from './storage-guard.js';
import { exportBackup, restoreBackup } from './backup.js';
import {
  getDictionaryInfo, countDownloadedShards, downloadWholeDictionary, clearDownloadedDictionary, DICTIONARY_CREDIT,
} from './dictionary.js';

async function coverStats() {
  const covers = await db.getAll('covers');
  return { count: covers.length, bytes: covers.reduce((sum, row) => sum + (row.blob?.size || 0), 0) };
}

const section = (title, ...children) => h('section', { class: 'settings-section' }, h('h3', {}, title), ...children);
// Same argument order as before (label, description, control) on top of the shared fieldRow.
const settingRow = (label, description, control) => fieldRow(label, control, description);

// Offline dictionary: how much is stored, download everything, or free the space again.
async function dictionarySection(render) {
  const [info, downloaded] = await Promise.all([getDictionaryInfo().catch(() => null), countDownloadedShards()]);
  const total = info?.shards.length || 0;
  const isComplete = total > 0 && downloaded >= total;

  const download = async () => {
    const progress = openProgress({ title: 'Downloading dictionary' });
    try {
      const finished = await downloadWholeDictionary({ signal: progress.signal, onProgress: progress.update });
      toast(finished ? 'Dictionary saved. It now works offline.' : 'Download stopped. Lookups still download what they need.');
    } catch {
      toast('Download failed. Check the internet connection and try again.', { duration: 6000 });
    }
    progress.close();
    render();
  };

  const clear = async () => {
    const confirmed = await confirmDialog({
      title: 'Delete downloaded dictionary',
      message: 'Delete the downloaded dictionary files? Your saved vocabulary stays. Lookups download files again when online.',
    });
    if (!confirmed) return;
    await clearDownloadedDictionary();
    toast('Dictionary files deleted.');
    render();
  };

  const description = info
    ? `${DICTIONARY_CREDIT.name}, ${formatNumber(info.words)} words (${formatBytes(info.bytes)}). Downloaded: ${formatNumber(downloaded)} of ${formatNumber(total)} files.`
    : 'Connect to the internet once to see the dictionary size.';

  return section('Dictionary',
    settingRow('Offline dictionary', `${description} Words you look up are kept automatically; download everything to use any word offline.`,
      h('div', { class: 'button-row' },
        downloaded ? h('button', { class: 'btn small danger', type: 'button', onclick: clear }, icon('trash', 16), 'Delete') : null,
        isComplete
          ? h('span', { class: 'badge badge-ok' }, icon('check', 14), 'Downloaded')
          : h('button', { class: 'btn small primary', type: 'button', disabled: !info, onclick: download }, icon('download', 16), 'Download all'))));
}

export async function openSettingsModal() {
  const body = h('div', { class: 'settings' }, h('p', { class: 'hint' }, 'Loading…'));
  const modal = openModal({ title: 'Settings', className: 'modal-wide', body, actions: [{ label: 'Close' }] });

  const render = async () => {
    const [persistent, estimate, covers, backup] = await Promise.all([
      isStoragePersistent(), getStorageEstimate(), coverStats(), getBackupStatus(),
    ]);

    const coverToggle = switchControl({
      checked: state.settings.coverMode !== 'off',
      label: 'Show cover thumbnails',
      onChange: async (checked) => {
        await state.setSettings({ coverMode: checked ? 'thumb' : 'off' });
        render();
      },
    });

    const blurToggle = switchControl({
      checked: state.settings.blurCovers,
      label: 'Blur covers',
      onChange: async (checked) => {
        await state.setSettings({ blurCovers: checked });
        render();
      },
    });
    blurToggle.disabled = state.settings.coverMode === 'off';

    const clearCovers = h('button', {
      class: 'btn small',
      type: 'button',
      disabled: !covers.count,
      onclick: async () => {
        const confirmed = await confirmDialog({
          title: 'Delete stored covers',
          message: `Delete ${formatNumber(covers.count)} cover thumbnails (${formatBytes(covers.bytes)})? Books show a plain placeholder until you use “Refresh metadata & covers” on a folder.`,
        });
        if (!confirmed) return;
        await db.clear('covers');
        const books = [...state.books.values()].map((book) => ({ ...book, hasCover: false }));
        await state.saveBooks(books);
        toast('Covers deleted.');
        render();
      },
    }, icon('trash', 16), 'Delete covers');

    const protectButton = h('button', {
      class: 'btn small',
      type: 'button',
      onclick: async () => {
        const granted = await ensurePersistentStorage();
        toast(granted ? 'Storage is now protected.' : 'The browser declined. Install the app (Add to Home screen) and try again.', { duration: 6000 });
        render();
      },
    }, icon('shield', 16), 'Protect');

    const usageRatio = estimate.quota ? estimate.usage / estimate.quota : 0;

    body.replaceChildren(
      section('Library',
        settingRow('Show cover thumbnails',
          `Stores a small thumbnail per book (about 5–8 KB each). Stored now: ${formatNumber(covers.count)} covers, ${formatBytes(covers.bytes)}.`,
          coverToggle),
        settingRow('Blur covers',
          'Covers stay blurred until you tap the eye button. A revealed cover stays visible until the app reloads.',
          blurToggle),
        settingRow('Stored covers', 'Free space by deleting all thumbnails.', clearCovers),
        settingRow('Folder access',
          supportsFolderHandles
            ? 'This browser remembers your book folders.'
            : 'This browser asks you to pick your book folder again once per session. Chrome or Edge on a PC remembers folders.',
          h('span', { class: `badge ${supportsFolderHandles ? 'badge-ok' : 'badge-warn'}` }, supportsFolderHandles ? 'Remembered' : 'Per session'))),

      section('Keep your data safe',
        settingRow('Storage protection',
          persistent
            ? 'Protected. The browser won’t delete the library to free up space. Clearing site data or uninstalling the browser still deletes it, so keep backups.'
            : 'Not protected. The browser may delete the library when the device is low on space. Install the app, then tap Protect.',
          persistent ? h('span', { class: 'badge badge-ok' }, icon('shield', 14), 'Protected') : protectButton),
        settingRow('Storage used',
          `${formatBytes(estimate.usage)} of ${formatBytes(estimate.quota)} available to this site.`,
          h('span', { class: 'num' }, formatPercent(usageRatio, 1))),
        settingRow('Last backup',
          backup.lastBackupAt
            ? `${formatDateTime(backup.lastBackupAt)}${backup.hasUnsavedChanges ? ' · changes since then are not backed up' : ' · up to date'}`
            : 'Never. Back up regularly and keep the file somewhere safe (Google Drive, PC).',
          h('div', { class: 'button-row' },
            h('button', { class: 'btn small', type: 'button', onclick: async () => { await restoreBackup(); render(); } }, icon('upload', 16), 'Restore'),
            h('button', { class: 'btn small primary', type: 'button', onclick: async () => { await exportBackup(); render(); } }, icon('download', 16), 'Back up')))),

      await dictionarySection(render),

      section('Offline',
        settingRow('Works without internet',
          navigator.serviceWorker?.controller
            ? 'Ready. The app is saved on this device and opens in flight mode.'
            : 'Not ready yet. Reload the page once while online.',
          h('span', { class: `badge ${navigator.serviceWorker?.controller ? 'badge-ok' : 'badge-warn'}` }, navigator.serviceWorker?.controller ? 'Ready' : 'Pending'))),
    );
  };

  await render();
  return modal;
}
