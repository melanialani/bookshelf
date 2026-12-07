// Book folders: add, import loose files, rescan, relocate (folder moved), remove,
// and recovering access when the browser can't reach a book file.

import { state, uid } from './state.js';
import { categorySelect } from './categories.js';
import {
  supportsFolderHandles, ROOT_MODES, FILES_ROOT_ID, FolderAccessError,
  pickFolderHandle, collectHandleEntries, pickFilesWithInput, filesToEntries,
  setSessionFiles, addSessionFile, rootAccessLabel, ensureHandlePermission,
} from './sources.js';
import { scanEntries } from './scanner.js';
import {
  h, openModal, openProgress, confirmDialog, choiceDialog, dialog, toast, openMenu,
} from './ui.js';
import { icon } from './icons.js';
import { formatNumber, formatDateTime } from './format.js';
import { ensurePersistentStorage } from './storage-guard.js';

const isAbort = (error) => error?.name === 'AbortError';

// ---------- Picking ----------

async function collectWithProgress(handle) {
  const progress = openProgress({ title: `Looking for books in “${handle.name}”` });
  try {
    const entries = await collectHandleEntries(handle, {
      signal: progress.signal,
      onProgress: (found) => progress.update({ text: `${formatNumber(found)} EPUB files found…` }),
    });
    return progress.signal.aborted ? null : entries;
  } finally {
    progress.close();
  }
}

async function findRootForHandle(handle) {
  for (const root of state.roots.values()) {
    if (root.handle && await root.handle.isSameEntry(handle)) return root;
  }
  return null;
}

// Asks which category new books go into. Resolves with categoryId (or null), or undefined when cancelled.
function askImportOptions({ title, message }) {
  return dialog({
    title,
    cancelValue: undefined,
    build: (done) => {
      let categoryId = null;
      const select = categorySelect({ onChange: (value) => { categoryId = value; } });
      return {
        body: h('div', { class: 'stack' },
          h('p', { class: 'dialog-message' }, message),
          h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Put new books in'), select),
          h('p', { class: 'hint' }, 'Books already in your library keep their category, progress, and notes.')),
        actions: [
          { label: 'Cancel', onClick: () => done(undefined) },
          { label: 'Start scan', variant: 'primary', onClick: () => done(categoryId) },
        ],
      };
    },
  });
}

async function runScan(root, entries, options = {}) {
  const progress = openProgress({ title: `Scanning “${root.name}”` });
  try {
    const stats = await scanEntries(root, entries, {
      ...options,
      signal: progress.signal,
      onProgress: (update) => progress.update(update),
    });
    progress.close();
    showScanSummary(root, stats);
    ensurePersistentStorage();
    return stats;
  } catch (error) {
    progress.close();
    toast(`Scan failed: ${error.message}`);
    return null;
  }
}

function showScanSummary(root, stats) {
  const row = (label, value) => h('tr', {}, h('td', {}, label), h('td', { class: 'num' }, formatNumber(value)));
  openModal({
    title: stats.cancelled ? 'Scan stopped' : 'Scan finished',
    className: 'modal-small',
    body: h('div', { class: 'stack' },
      h('p', { class: 'dialog-message' }, `Folder “${root.name}”`),
      h('table', { class: 'stat-table' }, h('tbody', {},
        row('EPUB files found', stats.found),
        row('New books added', stats.added),
        row('Moved / relinked', stats.relinked),
        stats.updated ? row('Metadata refreshed', stats.updated) : null,
        row('Unchanged', stats.unchanged),
        stats.duplicates ? row('Duplicate files skipped', stats.duplicates) : null,
        row('Not found (marked missing)', stats.missing),
        row('Could not be read', stats.failed))),
      stats.failures.length ? h('details', { class: 'failures' },
        h('summary', {}, 'Files that could not be read'),
        h('ul', {}, stats.failures.slice(0, 50).map((failure) => h('li', {}, h('strong', {}, failure.path), ` — ${failure.message}`)))) : null),
    actions: [{ label: 'Close', variant: 'primary' }],
  });
}

// ---------- Public actions ----------

export async function addFolder() {
  try {
    if (supportsFolderHandles) {
      const handle = await pickFolderHandle();
      const existing = await findRootForHandle(handle);
      if (existing) {
        toast(`“${handle.name}” is already in your library. Rescanning it.`);
        return rescanRoot(existing);
      }
      const entries = await collectWithProgress(handle);
      if (!entries) return null;
      const categoryId = await askImportOptions({
        title: 'Add folder',
        message: `Found ${formatNumber(entries.length)} EPUB files in “${handle.name}” (subfolders included).`,
      });
      if (categoryId === undefined) return null;
      const root = {
        id: uid(), name: handle.name, mode: ROOT_MODES.handle, handle, addedAt: Date.now(), lastScanAt: null,
      };
      await state.saveRoot(root);
      return runScan(root, entries, { categoryId, fullRescan: true });
    }

    const files = await pickFilesWithInput({ directory: true });
    if (!files.length) return null;
    return importPickedFiles(files, { title: 'Add folder' });
  } catch (error) {
    if (!isAbort(error)) toast(`Could not open folder: ${error.message}`);
    return null;
  }
}

export async function importFiles() {
  const files = await pickFilesWithInput({ directory: false });
  if (!files.length) return null;
  return importPickedFiles(files, { title: 'Import files' });
}

async function importPickedFiles(files, { title }) {
  const { folderName, entries } = filesToEntries(files);
  if (!entries.length) {
    toast('No EPUB files were selected.');
    return null;
  }
  const categoryId = await askImportOptions({
    title,
    message: folderName
      ? `Found ${formatNumber(entries.length)} EPUB files in “${folderName}”.`
      : `${formatNumber(entries.length)} EPUB files selected.`,
  });
  if (categoryId === undefined) return null;

  let root;
  if (folderName) {
    root = [...state.roots.values()].find((item) => item.mode === ROOT_MODES.folder && item.name === folderName)
      || { id: uid(), name: folderName, mode: ROOT_MODES.folder, addedAt: Date.now(), lastScanAt: null };
  } else {
    root = state.roots.get(FILES_ROOT_ID)
      || { id: FILES_ROOT_ID, name: 'Imported files', mode: ROOT_MODES.files, addedAt: Date.now(), lastScanAt: null };
  }
  await state.saveRoot(root);
  setSessionFiles(root.id, entries, { merge: !folderName });
  return runScan(root, entries, { categoryId, fullRescan: Boolean(folderName) });
}

export async function rescanRoot(root, { refreshMeta = false } = {}) {
  try {
    if (root.handle) {
      if (!(await ensureHandlePermission(root))) {
        toast('Permission to read the folder was not granted.');
        return null;
      }
      const entries = await collectWithProgress(root.handle);
      if (!entries) return null;
      return runScan(root, entries, { fullRescan: true, refreshMeta });
    }
    if (root.mode === ROOT_MODES.handle) return relocateRoot(root);

    const isFolder = root.mode === ROOT_MODES.folder;
    const files = await pickFilesWithInput({ directory: isFolder });
    if (!files.length) return null;
    const { folderName, entries } = filesToEntries(files);
    if (isFolder && folderName && folderName !== root.name) {
      const proceed = await confirmDialog({
        title: 'Different folder',
        message: `You picked “${folderName}”, but this library folder is “${root.name}”. Use “${folderName}” as its new location?`,
        confirmLabel: 'Use this folder',
        danger: false,
      });
      if (!proceed) return null;
      await state.saveRoot({ ...root, name: folderName });
    }
    setSessionFiles(root.id, entries, { merge: !isFolder });
    return runScan(state.roots.get(root.id), entries, { fullRescan: isFolder, refreshMeta });
  } catch (error) {
    if (!isAbort(error)) toast(`Rescan failed: ${error.message}`);
    return null;
  }
}

// The whole folder moved (or this is a restored backup on a new device): point the root at a new folder.
export async function relocateRoot(root) {
  try {
    if (supportsFolderHandles) {
      const handle = await pickFolderHandle();
      const entries = await collectWithProgress(handle);
      if (!entries) return null;
      const updated = { ...root, handle, name: handle.name, mode: ROOT_MODES.handle };
      await state.saveRoot(updated);
      return runScan(updated, entries, { fullRescan: true });
    }
    const files = await pickFilesWithInput({ directory: true });
    if (!files.length) return null;
    const { folderName, entries } = filesToEntries(files);
    const updated = {
      ...root, handle: null, name: folderName || root.name, mode: folderName ? ROOT_MODES.folder : ROOT_MODES.files,
    };
    await state.saveRoot(updated);
    setSessionFiles(updated.id, entries);
    return runScan(updated, entries, { fullRescan: Boolean(folderName) });
  } catch (error) {
    if (!isAbort(error)) toast(`Could not change folder: ${error.message}`);
    return null;
  }
}

export async function rescanAll() {
  const roots = [...state.roots.values()];
  if (!roots.length) {
    toast('No folders yet. Add a folder first.');
    return;
  }
  for (const root of roots) {
    // Session-only folders need a new pick, so each one asks in turn.
    // eslint-disable-next-line no-await-in-loop
    await rescanRoot(root);
  }
}

async function removeRoot(root) {
  const bookCount = [...state.books.values()].filter((book) => book.rootId === root.id).length;
  const confirmed = await confirmDialog({
    title: 'Remove folder',
    message: `Remove “${root.name}” and its ${formatNumber(bookCount)} books from the library? Reading progress and notes for these books are deleted too. The files on your device are not touched.`,
    confirmLabel: 'Remove',
  });
  if (!confirmed) return;
  await state.deleteRoot(root.id);
  toast(`Removed “${root.name}”.`);
}

// ---------- Folders modal ----------

export function openFoldersModal() {
  const list = h('div', { class: 'folder-list' });
  const render = () => {
    const roots = [...state.roots.values()].sort((a, b) => a.name.localeCompare(b.name));
    const books = [...state.books.values()];
    list.replaceChildren(...(roots.length ? roots.map((root) => {
      const rootBooks = books.filter((book) => book.rootId === root.id);
      const missing = rootBooks.filter((book) => book.missing).length;
      const moreButton = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Folder actions' }, icon('more'));
      moreButton.addEventListener('click', (event) => {
        event.stopPropagation();
        openMenu(moreButton, [
          { label: 'Rescan', icon: 'refresh', onClick: () => rescanRoot(root) },
          { label: 'Refresh metadata & covers', icon: 'book', onClick: () => rescanRoot(root, { refreshMeta: true }) },
          root.mode !== ROOT_MODES.files ? { label: 'Change location (folder moved)', icon: 'folder', onClick: () => relocateRoot(root) } : null,
          { separator: true },
          { label: 'Remove from library', icon: 'trash', danger: true, onClick: () => removeRoot(root) },
        ]);
      });
      return h('div', { class: 'folder-row' },
        h('div', { class: 'folder-icon' }, icon(root.mode === ROOT_MODES.files ? 'file' : 'folder')),
        h('div', { class: 'folder-main' },
          h('div', { class: 'folder-name' }, root.name),
          h('div', { class: 'folder-meta' },
            `${formatNumber(rootBooks.length)} books`,
            missing ? h('span', { class: 'text-warning' }, ` · ${formatNumber(missing)} missing`) : null,
            ` · ${rootAccessLabel(root)}`,
            ` · Last scan ${formatDateTime(root.lastScanAt)}`)),
        h('button', { class: 'btn small', type: 'button', onclick: () => rescanRoot(root) }, icon('refresh', 16), 'Rescan'),
        moreButton);
    }) : [h('div', { class: 'empty-small' }, 'No folders yet.')]));
  };
  render();
  const unsubscribe = state.onChange((topic) => { if (topic === 'roots' || topic === 'books') render(); });

  openModal({
    title: 'Folders',
    className: 'modal-wide',
    body: h('div', { class: 'stack' },
      h('p', { class: 'hint' },
        supportsFolderHandles
          ? 'This browser remembers your folders. Books are read straight from your device and never copied.'
          : 'This browser can’t remember folders, so it asks you to pick the folder again once per session. Books are never copied. Chrome or Edge on a PC can remember folders.'),
      list),
    actions: [
      { label: 'Import files', icon: 'file', align: 'start', onClick: () => importFiles() },
      { label: 'Rescan all', icon: 'refresh', onClick: () => rescanAll() },
      { label: 'Add folder', icon: 'plus', variant: 'primary', onClick: () => addFolder() },
    ],
    onClose: unsubscribe,
  });
}

// ---------- Recovering access when opening a book ----------

async function pickSingleBookFile(book) {
  const files = await pickFilesWithInput({ directory: false });
  const file = files[0];
  if (!file) return null;
  if (file.size !== book.fileSize) {
    const proceed = await confirmDialog({
      title: 'Different file',
      message: `“${file.name}” doesn’t look like the same file as “${book.fileName}”. Open it anyway?`,
      confirmLabel: 'Open anyway',
      danger: false,
    });
    if (!proceed) return null;
    return file;
  }
  addSessionFile(book.rootId, book.path, file);
  return file;
}

// Returns a File to open, or null if the user gave up.
export async function resolveAccessError(error, book) {
  if (!(error instanceof FolderAccessError)) throw error;
  const { root, reason } = error;
  const messages = {
    session: `This browser forgets folder access when the app closes. Pick “${root?.name}” again to open books from it this session.`,
    denied: `Permission to read “${root?.name}” was not granted.`,
    missing: `“${book.fileName}” was not found at “${root?.name}/${book.path}”. It may have been moved or renamed.`,
    unlinked: `The folder for this book isn’t linked on this device yet (for example after restoring a backup). Pick the folder where your books are.`,
  };
  const choices = [];
  if (reason === 'session' && root.mode === ROOT_MODES.folder) choices.push({ value: 'rescan', label: `Pick folder “${root.name}”`, icon: 'folder' });
  if (reason === 'session' && root.mode === ROOT_MODES.files) choices.push({ value: 'rescan', label: 'Pick the files again', icon: 'file' });
  if (reason === 'denied') choices.push({ value: 'retry', label: 'Try again', icon: 'refresh' });
  if (reason === 'missing') choices.push({ value: 'rescan', label: `Rescan “${root.name}”`, icon: 'refresh' });
  if (reason === 'unlinked' || reason === 'missing') choices.push({ value: 'relocate', label: 'Pick the folder where it is now', icon: 'folder' });
  choices.push({ value: 'file', label: 'Pick just this book file', icon: 'file' });

  const choice = await choiceDialog({ title: 'Can’t open this book yet', message: messages[reason], choices });
  if (!choice) return null;
  if (choice === 'file') return pickSingleBookFile(book);
  if (choice === 'retry') return 'retry';
  if (choice === 'rescan') await rescanRoot(root);
  if (choice === 'relocate') await relocateRoot(root || { id: book.rootId, name: 'Books', mode: ROOT_MODES.handle });
  return 'retry';
}
