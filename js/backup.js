// Backup and restore of the library: catalog, categories, progress, highlights,
// notes, bookmarks, settings, themes, uploaded fonts and background images,
// saved vocabulary and reading statistics (format 3).
// Book files are not included: they stay on the device and are relinked by
// adding the folder on the new device.

import * as db from './db.js';
import { state, FAVORITES_ID } from './state.js';
import { pickFilesWithInput } from './sources.js';
import { encodeAssets, decodeAssets } from './assets.js';
import {
  h, openModal, confirmDialog, choiceDialog, toast, downloadBlob,
} from './ui.js';
import { formatNumber, formatDateTime, dayKey } from './format.js';
import { markBackupDone } from './storage-guard.js';

// 1: library · 2: + annotations, assets · 3: + vocabulary, readingDays. Older formats still restore.
export const BACKUP_FORMAT = 3;
const APP_ID = 'web-reader';
const DATA_STORES = ['books', 'categories', 'roots', 'annotations', 'assets', 'vocabulary', 'readingDays'];

// ---------- Pure logic (unit-tested) ----------

export function validateBackup(payload) {
  if (payload?.app !== APP_ID || !Array.isArray(payload.books)) throw new Error('This is not a Bookshelf backup file.');
  if (!(payload.format >= 1)) throw new Error('This backup file is damaged (unknown format).');
  if (payload.format > BACKUP_FORMAT) throw new Error('This backup was made by a newer version of the app. Update the app first.');
}

// Restored roots can't carry folder handles, so they must be relinked on this device.
const unlinkedRoot = ({ handle, ...root }) => ({ ...root, handle: null });

// Merges records by id: new ids are added; for ids in both, `pickIncoming(existing, incoming)` decides.
function mergeById(currentById, incomingList = [], pickIncoming) {
  return incomingList.filter((incoming) => {
    const existing = currentById.get(incoming.id);
    return !existing || pickIncoming(existing, incoming);
  });
}

/**
 * Works out what to write when merging a backup into the current library.
 * @param current { books: Map, categories: [], rootIds: Set, annotationIds: Set, assetIds: Set,
 *                  vocabulary: Map, readingDays: Map }
 * @returns { books, categories, roots, annotations, assets, vocabulary, readingDays } records to put
 */
export function planMerge(current, payload) {
  const categoryIdMap = new Map();
  const categories = [];
  (payload.categories || []).forEach((category) => {
    const match = current.categories.find((item) => item.id === category.id
      || item.name.toLowerCase() === category.name.toLowerCase()
      || (category.id === FAVORITES_ID && item.id === FAVORITES_ID));
    if (match) categoryIdMap.set(category.id, match.id);
    else {
      categoryIdMap.set(category.id, category.id);
      categories.push(category);
    }
  });

  const books = payload.books.map((incoming) => {
    const mappedCategory = incoming.categoryId ? categoryIdMap.get(incoming.categoryId) || null : null;
    const existing = current.books.get(incoming.id);
    if (!existing) return { ...incoming, categoryId: mappedCategory };
    const incomingIsNewer = (incoming.lastReadAt || 0) > (existing.lastReadAt || 0);
    return {
      ...existing,
      categoryId: existing.categoryId || mappedCategory,
      ...(incomingIsNewer ? {
        cfi: incoming.cfi,
        progress: incoming.progress,
        lastReadAt: incoming.lastReadAt,
        status: incoming.status,
        finishedAt: incoming.finishedAt ?? null,
      } : {}),
    };
  });

  return {
    books,
    categories,
    roots: (payload.roots || []).filter((root) => !current.rootIds.has(root.id)).map(unlinkedRoot),
    annotations: (payload.annotations || []).filter((item) => !current.annotationIds.has(item.id)),
    assets: (payload.assets || []).filter((item) => !current.assetIds.has(item.id)),
    // A word reviewed more recently in the backup brings its review state along.
    vocabulary: mergeById(current.vocabulary, payload.vocabulary, (existing, incoming) => (incoming.reviewedAt || 0) > (existing.reviewedAt || 0)),
    // The same day and book read on two devices: keep the longer record (adding would count backups twice).
    readingDays: mergeById(current.readingDays, payload.readingDays, (existing, incoming) => incoming.ms > existing.ms),
  };
}

// ---------- Export ----------

async function buildBackup() {
  const [books, categories, roots, annotations, assets, vocabulary, readingDays] = await Promise.all(
    DATA_STORES.map((store) => db.getAll(store)),
  );
  return {
    app: APP_ID,
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    counts: {
      books: books.length, annotations: annotations.length, assets: assets.length, vocabulary: vocabulary.length,
    },
    books,
    categories,
    roots: roots.map(unlinkedRoot),
    annotations,
    assets: await encodeAssets(assets),
    vocabulary,
    readingDays,
    settings: state.settings,
  };
}

async function saveJson(blob, fileName) {
  if (!window.showSaveFilePicker) {
    downloadBlob(blob, fileName);
    return true;
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: fileName,
      types: [{ description: 'Bookshelf backup', accept: { 'application/json': ['.json'] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  } catch (error) {
    if (error.name === 'AbortError') return false;
    downloadBlob(blob, fileName);
    return true;
  }
}

export async function exportBackup() {
  const payload = await buildBackup();
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const saved = await saveJson(blob, `bookshelf-backup-${dayKey(Date.now())}.json`);
  if (!saved) return false;
  await markBackupDone();
  state.emit('backup');
  toast(`Backup saved: ${formatNumber(payload.books.length)} books, ${formatNumber(payload.annotations.length)} highlights, notes & bookmarks.`);
  return true;
}

// ---------- Restore ----------

async function replaceAll(payload) {
  const keepCoverIds = new Set(payload.books.map((book) => book.id));
  const coverIds = await db.getAllKeys('covers');
  await db.removeMany('covers', coverIds.filter((id) => !keepCoverIds.has(id)));
  await Promise.all([...DATA_STORES, 'locations'].map((store) => db.clear(store)));

  await db.putMany('books', payload.books);
  await db.putMany('categories', payload.categories || []);
  await db.putMany('roots', (payload.roots || []).map(unlinkedRoot));
  await db.putMany('annotations', payload.annotations || []);
  await db.putMany('assets', await decodeAssets(payload.assets));
  await db.putMany('vocabulary', payload.vocabulary || []); // missing in format 1–2 backups
  await db.putMany('readingDays', payload.readingDays || []);
  if (payload.settings) await db.setKv('settings', payload.settings);
}

async function mergeInto(payload) {
  const [annotationIds, assetIds, vocabulary, readingDays] = await Promise.all([
    db.getAllKeys('annotations'), db.getAllKeys('assets'), db.getAll('vocabulary'), db.getAll('readingDays'),
  ]);
  const byId = (records) => new Map(records.map((record) => [record.id, record]));
  const plan = planMerge({
    books: state.books,
    categories: state.categories,
    rootIds: new Set(state.roots.keys()),
    annotationIds: new Set(annotationIds),
    assetIds: new Set(assetIds),
    vocabulary: byId(vocabulary),
    readingDays: byId(readingDays),
  }, payload);
  await db.putMany('categories', plan.categories);
  await db.putMany('roots', plan.roots);
  await db.putMany('books', plan.books);
  await db.putMany('annotations', plan.annotations);
  await db.putMany('assets', await decodeAssets(plan.assets));
  await db.putMany('vocabulary', plan.vocabulary);
  await db.putMany('readingDays', plan.readingDays);
}

export async function restoreBackup() {
  const [file] = await pickFilesWithInput({ multiple: false, accept: '.json,application/json' });
  if (!file) return;

  let payload;
  try {
    payload = JSON.parse(await file.text());
    validateBackup(payload);
  } catch (error) {
    toast(error instanceof SyntaxError ? 'The file is not valid JSON.' : error.message, { duration: 6000 });
    return;
  }

  const summary = `Backup from ${formatDateTime(Date.parse(payload.exportedAt))}: ${formatNumber(payload.books.length)} books, ${formatNumber(payload.categories?.length || 0)} categories, ${formatNumber(payload.annotations?.length || 0)} highlights, notes & bookmarks, ${formatNumber(payload.vocabulary?.length || 0)} saved words.`;
  const mode = await choiceDialog({
    title: 'Restore backup',
    message: summary,
    choices: [
      {
        value: 'merge', icon: 'layers', label: 'Merge with this library',
        description: 'Adds books, categories, notes, themes, words, and statistics. For books in both, the most recent reading position wins.',
      },
      {
        value: 'replace', icon: 'refresh', variant: 'danger', label: 'Replace this library',
        description: 'Deletes the current library on this device and uses the backup instead.',
      },
    ],
  });
  if (!mode) return;
  if (mode === 'replace') {
    const confirmed = await confirmDialog({
      title: 'Replace library?',
      message: `The current library on this device (${formatNumber(state.books.size)} books, with their progress and notes) will be deleted and replaced by the backup. This cannot be undone.`,
      confirmLabel: 'Replace',
    });
    if (!confirmed) return;
    await replaceAll(payload);
  } else {
    await mergeInto(payload);
  }

  await state.load();
  ['books', 'categories', 'roots', 'settings'].forEach((topic) => state.emit(topic));
  openModal({
    title: 'Backup restored',
    className: 'modal-small',
    body: h('div', { class: 'stack' },
      h('p', { class: 'dialog-message' }, 'Your library, categories, reading progress, notes, vocabulary, and statistics are back.'),
      h('p', { class: 'hint' }, 'Book files aren’t inside the backup. On this device, open Folders and add the folder where your books are (or use “Change location” on an old folder). Books are matched automatically by file name and size. Covers come back after the scan.')),
    actions: [{ label: 'OK', variant: 'primary' }],
  });
}
