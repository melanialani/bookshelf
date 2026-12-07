// Imports and rescans EPUB files from a folder. Matches files to known books so
// moved or renamed folders keep reading progress, categories, and notes.

import * as db from './db.js';
import { state } from './state.js';
import { readEpubMetadata, computeBookId } from './epub-meta.js';

const BATCH_SIZE = 50;
// Books read at the same time. Reading covers is the slow part; 4 at once is about twice as fast
// on a PC and lets file reads overlap on phones, without holding many large files in memory.
const PARALLEL_READS = 4;
const yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0));
const nameSizeKey = (name, size) => `${name.toLowerCase()}|${size}`;

/**
 * Runs `prepare(item)` for up to `limit` items ahead, but hands the results back one by one in
 * the original order ({ value } or { error }). The caller decides about each item in order, so
 * matching and duplicate detection stay exactly as if the items were read one at a time.
 */
export async function* preparedInOrder(items, limit, prepare) {
  const inFlight = [];
  let nextIndex = 0;
  const startNext = () => {
    if (nextIndex >= items.length) return;
    const item = items[nextIndex];
    nextIndex += 1;
    inFlight.push(Promise.resolve().then(() => prepare(item)).then((value) => ({ value }), (error) => ({ error })));
  };
  for (let i = 0; i < limit; i += 1) startNext();
  while (inFlight.length) {
    const result = await inFlight.shift(); // eslint-disable-line no-await-in-loop
    startNext();
    yield result;
  }
}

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

/** Folder part of a path relative to the library folder: "Fiction/Fantasy/a.epub" → "Fiction/Fantasy", "a.epub" → "". */
export function subfolderOf(path) {
  const parts = path.split('/').filter(Boolean);
  return parts.slice(0, -1).join('/');
}

/**
 * Returns a function that gives the category id for a book path, using the subfolder path as the
 * category name (created when needed). Books directly in the library folder get `fallbackId`.
 * Ids are cached per subfolder so a big scan doesn't search the category list for every book.
 */
function folderCategoryResolver(fallbackId) {
  const idBySubfolder = new Map();
  return async (path) => {
    const subfolder = subfolderOf(path);
    if (!subfolder) return fallbackId;
    if (!idBySubfolder.has(subfolder)) idBySubfolder.set(subfolder, await state.findOrCreateCategory(subfolder));
    return idBySubfolder.get(subfolder);
  };
}

/**
 * Puts the books of a folder that have no category yet into the category named after their
 * subfolder. Books that already have a category (Favorites included) are left alone.
 * @returns number of books that got a category
 */
export async function applyFolderCategories(root) {
  const categoryFor = folderCategoryResolver(null);
  const updated = [];
  for (const book of state.books.values()) {
    if (book.rootId !== root.id || book.categoryId) continue;
    const categoryId = await categoryFor(book.path); // eslint-disable-line no-await-in-loop
    if (categoryId) updated.push({ ...book, categoryId });
  }
  await state.saveBooks(updated);
  return updated.length;
}

/**
 * @param root          library root (folder) record
 * @param entries       [{ path, file? , getFile? }]
 * @param options.fullRescan   mark books of this root that were not found as missing
 * @param options.refreshMeta  re-read metadata and covers of known books too
 * @param options.categoryId   category for newly added books
 * @param options.categoryFromFolders  new books in a subfolder go to the category named after it
 *                             (books directly in the folder get `categoryId`). Defaults to the
 *                             folder's own setting, so rescans keep doing it.
 */
export async function scanEntries(root, entries, {
  categoryId = null, categoryFromFolders = Boolean(root.categoryFromFolders),
  fullRescan = true, refreshMeta = false, onProgress, signal,
} = {}) {
  const categoryFor = categoryFromFolders ? folderCategoryResolver(categoryId) : async () => categoryId;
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
  const findKnownBook = (path, file) => {
    const atPath = byRootPath.get(path);
    return atPath && atPath.fileSize === file.size ? atPath : byNameSize.get(nameSizeKey(file.name, file.size));
  };

  // The slow part (opening the file, reading metadata and the cover) runs a few books ahead.
  const readAhead = async (entry) => {
    const file = entry.file || await entry.getFile();
    const needsMeta = !findKnownBook(entry.path, file) || refreshMeta;
    return { file, meta: needsMeta ? await readEpubMetadata(file, { withCover }) : null };
  };

  let i = 0;
  for await (const prepared of preparedInOrder(entries, PARALLEL_READS, readAhead)) {
    if (signal?.aborted) break;
    const entry = entries[i];
    onProgress?.({ done: i, total: entries.length, current: entry.path });

    try {
      if (prepared.error) throw prepared.error;
      const { file } = prepared.value;
      let book = findKnownBook(entry.path, file);
      let { meta } = prepared.value;

      if (!book || refreshMeta) {
        meta ??= await readEpubMetadata(file, { withCover }); // a book added earlier in this scan was a match when read ahead
        if (!book) book = state.books.get(computeBookId(meta, file.size));
      }

      // A copy of a book added earlier in this scan is not in state.books yet, so check `seen` by id too.
      const id = book ? book.id : computeBookId(meta, file.size);
      if (seen.has(id)) {
        stats.duplicates += 1;
      } else if (!book) {
        const record = newBookRecord({
          id, meta, file, root, path: entry.path, categoryId: await categoryFor(entry.path),
        });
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
    i += 1;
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

