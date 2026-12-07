// Imports and rescans EPUB files from a folder. Matches files to known books so
// moved or renamed folders keep reading progress, categories, and notes.

import * as db from './db.js';
import { state } from './state.js';
import { readEpubMetadata, computeBookId } from './epub-meta.js';

const BATCH_SIZE = 50;
const yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0));
const nameSizeKey = (name, size) => `${name.toLowerCase()}|${size}`;

function newBookRecord({ id, meta, file, root, path, categoryId }) {
  return {
    id,
    title: meta.title,
    authors: meta.authors,
    authorSort: meta.authorSort,
    description: meta.description,
    tags: meta.tags,
    series: meta.series,
    seriesIndex: meta.seriesIndex,
    language: meta.language,
    publisher: meta.publisher,
    published: meta.published,
    identifier: meta.identifier,
    hasCover: Boolean(meta.coverBlob),
    fileName: file.name,
    fileSize: file.size,
    rootId: root.id,
    path,
    categoryId: categoryId || null,
    addedAt: Date.now(),
    lastReadAt: null,
    progress: 0,
    cfi: null,
    status: 'unread',
    missing: false,
  };
}

function metadataPatch(meta) {
  return {
    title: meta.title,
    authors: meta.authors,
    authorSort: meta.authorSort,
    description: meta.description,
    tags: meta.tags,
    series: meta.series,
    seriesIndex: meta.seriesIndex,
    language: meta.language,
    publisher: meta.publisher,
    published: meta.published,
    identifier: meta.identifier,
    hasCover: Boolean(meta.coverBlob),
  };
}

/**
 * @param root          library root (folder) record
 * @param entries       [{ path, file? , getFile? }]
 * @param options.fullRescan   mark books of this root that were not found as missing
 * @param options.refreshMeta  re-read metadata and covers of known books too
 * @param options.categoryId   category for newly added books
 */
export async function scanEntries(root, entries, {
  categoryId = null, fullRescan = true, refreshMeta = false, onProgress, signal,
} = {}) {
  const withCover = state.settings.coverMode !== 'off';
  const allBooks = [...state.books.values()];
  const byRootPath = new Map(allBooks.filter((book) => book.rootId === root.id).map((book) => [book.path, book]));
  const byNameSize = new Map(allBooks.map((book) => [nameSizeKey(book.fileName, book.fileSize), book]));
  const seen = new Set();
  const stats = {
    found: entries.length, added: 0, relinked: 0, updated: 0, unchanged: 0, duplicates: 0, missing: 0, failed: 0, failures: [],
  };
  const pendingBooks = [];
  const pendingCovers = [];

  const flush = async () => {
    if (pendingCovers.length) await db.putMany('covers', pendingCovers.splice(0));
    if (pendingBooks.length) await state.saveBooks(pendingBooks.splice(0));
  };

  for (let i = 0; i < entries.length; i += 1) {
    if (signal?.aborted) break;
    const entry = entries[i];
    onProgress?.({ done: i, total: entries.length, current: entry.path });

    try {
      const file = entry.file || await entry.getFile();
      const atPath = byRootPath.get(entry.path);
      let book = atPath && atPath.fileSize === file.size ? atPath : byNameSize.get(nameSizeKey(file.name, file.size));
      let meta = null;

      if (!book || refreshMeta) {
        meta = await readEpubMetadata(file, { withCover });
        if (!book) book = state.books.get(computeBookId(meta, file.size));
      }

      if (book && seen.has(book.id)) {
        stats.duplicates += 1;
      } else if (!book) {
        const id = computeBookId(meta, file.size);
        const record = newBookRecord({ id, meta, file, root, path: entry.path, categoryId });
        if (meta.coverBlob) pendingCovers.push({ id, blob: meta.coverBlob });
        pendingBooks.push(record);
        byNameSize.set(nameSizeKey(file.name, file.size), record);
        seen.add(id);
        stats.added += 1;
      } else {
        const current = state.books.get(book.id) || book;
        const moved = current.rootId !== root.id || current.path !== entry.path || current.missing;
        seen.add(book.id);
        if (moved || meta) {
          const patch = { rootId: root.id, path: entry.path, fileName: file.name, missing: false };
          if (meta) {
            Object.assign(patch, metadataPatch(meta));
            if (meta.coverBlob) pendingCovers.push({ id: book.id, blob: meta.coverBlob });
          }
          pendingBooks.push({ ...current, ...patch });
          if (moved) stats.relinked += 1;
          else stats.updated += 1;
        } else {
          stats.unchanged += 1;
        }
      }
    } catch (error) {
      stats.failed += 1;
      stats.failures.push({ path: entry.path, message: error.message || String(error) });
    }

    if (pendingBooks.length >= BATCH_SIZE) await flush();
    if (i % 8 === 0) await yieldToUi();
  }
  await flush();

  if (fullRescan && !signal?.aborted) {
    const lost = [...state.books.values()]
      .filter((book) => book.rootId === root.id && !seen.has(book.id) && !book.missing)
      .map((book) => ({ ...book, missing: true }));
    stats.missing = lost.length;
    await state.saveBooks(lost);
  }

  stats.cancelled = Boolean(signal?.aborted);
  await state.saveRoot({ ...state.roots.get(root.id), lastScanAt: Date.now() });
  onProgress?.({ done: entries.length, total: entries.length, current: '' });
  return stats;
}

