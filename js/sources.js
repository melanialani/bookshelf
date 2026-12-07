// Access to book files that stay on the device.
//
// Chromium (desktop, and Android when supported) can remember a folder handle,
// so books open straight from disk. Firefox and other browsers can't, so the
// user re-picks the folder once per session and we keep the File objects in memory.

import { state } from './state.js';

export const supportsFolderHandles = typeof window.showDirectoryPicker === 'function';

export const ROOT_MODES = {
  handle: 'handle', // remembered folder (File System Access API)
  folder: 'folder', // folder picked again each session
  files: 'files', // individually picked files, re-picked each session
};

export const FILES_ROOT_ID = 'imported-files';

const sessionFiles = new Map(); // rootId -> Map(path -> File)

export class FolderAccessError extends Error {
  constructor(root, reason) {
    super(`Cannot access books in "${root?.name || 'unknown folder'}" (${reason})`);
    this.root = root;
    this.reason = reason; // 'session' | 'denied' | 'missing' | 'unlinked'
  }
}

export const isEpubName = (name) => /\.epub$/i.test(name);

export async function pickFolderHandle() {
  return window.showDirectoryPicker({ id: 'web-reader-books', mode: 'read' });
}

export async function collectHandleEntries(directoryHandle, { onProgress, signal } = {}) {
  const entries = [];
  const walk = async (handle, prefix) => {
    for await (const [name, child] of handle.entries()) {
      if (signal?.aborted) return;
      if (child.kind === 'directory') {
        await walk(child, `${prefix}${name}/`);
      } else if (isEpubName(name)) {
        entries.push({ path: `${prefix}${name}`, getFile: () => child.getFile() });
        if (entries.length % 25 === 0) onProgress?.(entries.length);
      }
    }
  };
  await walk(directoryHandle, '');
  onProgress?.(entries.length);
  return entries;
}

// Opens the browser's file picker. With `directory`, the user picks a folder
// (webkitdirectory). Resolves with an empty array when cancelled.
export function pickFilesWithInput({ directory = false, multiple = true, accept = '' } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    if (accept) input.accept = accept;
    if (directory) input.webkitdirectory = true;
    input.style.display = 'none';
    const finish = (files) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish([...input.files]));
    input.addEventListener('cancel', () => finish([]));
    document.body.append(input);
    input.click();
  });
}

// Turns picked File objects into scan entries. Returns the folder name when the
// browser supplied relative paths (folder pick), or null for loose files.
export function filesToEntries(files) {
  const epubs = files.filter((file) => isEpubName(file.name));
  const hasRelativePaths = epubs.length > 0 && epubs.every((file) => file.webkitRelativePath);
  if (!hasRelativePaths) {
    return { folderName: null, entries: epubs.map((file) => ({ path: file.name, file })) };
  }
  const folderName = epubs[0].webkitRelativePath.split('/')[0];
  return {
    folderName,
    entries: epubs.map((file) => ({ path: file.webkitRelativePath.split('/').slice(1).join('/'), file })),
  };
}

export function setSessionFiles(rootId, entries, { merge = false } = {}) {
  const map = merge && sessionFiles.has(rootId) ? sessionFiles.get(rootId) : new Map();
  entries.forEach((entry) => map.set(entry.path, entry.file));
  sessionFiles.set(rootId, map);
}

export function addSessionFile(rootId, path, file) {
  if (!sessionFiles.has(rootId)) sessionFiles.set(rootId, new Map());
  sessionFiles.get(rootId).set(path, file);
}

export const hasSessionFiles = (rootId) => (sessionFiles.get(rootId)?.size || 0) > 0;

export function rootAccessLabel(root) {
  if (root.handle) return 'Remembered';
  if (root.mode === ROOT_MODES.handle) return 'Not linked on this device';
  return hasSessionFiles(root.id) ? 'Available this session' : 'Pick again each session';
}

async function resolveHandlePath(directoryHandle, path) {
  const parts = path.split('/');
  let current = directoryHandle;
  for (const part of parts.slice(0, -1)) current = await current.getDirectoryHandle(part);
  return current.getFileHandle(parts[parts.length - 1]);
}

export async function ensureHandlePermission(root) {
  let permission = await root.handle.queryPermission({ mode: 'read' });
  if (permission !== 'granted') permission = await root.handle.requestPermission({ mode: 'read' });
  return permission === 'granted';
}

export async function getBookFile(book) {
  const root = state.roots.get(book.rootId);
  if (!root) throw new FolderAccessError(null, 'unlinked');

  const sessionFile = sessionFiles.get(root.id)?.get(book.path);
  if (sessionFile) return sessionFile;

  if (root.handle) {
    if (!(await ensureHandlePermission(root))) throw new FolderAccessError(root, 'denied');
    try {
      const fileHandle = await resolveHandlePath(root.handle, book.path);
      return await fileHandle.getFile();
    } catch (error) {
      if (error.name === 'NotFoundError' || error.name === 'TypeMismatchError') {
        throw new FolderAccessError(root, 'missing');
      }
      throw error;
    }
  }

  if (root.mode === ROOT_MODES.handle) throw new FolderAccessError(root, 'unlinked');
  throw new FolderAccessError(root, 'session');
}
