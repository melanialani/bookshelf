// In-memory library state backed by IndexedDB. Every mutation goes through here.

import * as db from './db.js';
import { DEFAULT_READER_SETTINGS } from './reader-style.js';

export const FAVORITES_ID = 'fav';

const DEFAULT_SETTINGS = {
  coverMode: 'thumb', // 'thumb' | 'off'
  blurCovers: true, // covers stay blurred until the eye button reveals them
  libraryView: 'grid', // 'grid' | 'list'
  librarySort: 'recent-read',
  reader: DEFAULT_READER_SETTINGS,
  customThemes: [], // [{ id, name, values }]
  replaceRules: [], // [{ id, find, replace, regex, caseSensitive, wholeWord, scope, enabled }]
  dailyGoalMinutes: 0, // reading goal per day; 0 = no goal
  yearlyBookGoal: 0, // books to finish this year; 0 = no goal
};

const listeners = new Set();
let changeTimer = null;

export const uid = () => (crypto.randomUUID
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

/** When the book was finished: kept from the first time, cleared when it isn't finished anymore. */
export const finishedAtFor = (book, status, now = Date.now()) => (status === 'finished' ? book.finishedAt || now : null);

// Fields that change when a book's reading status is set by hand.
export function statusPatch(book, status) {
  const finishedAt = finishedAtFor(book, status);
  if (status === 'unread') return { status, progress: 0, cfi: null, finishedAt };
  return {
    status, progress: book.progress || 0, cfi: book.cfi || null, finishedAt,
  };
}

// Exported for tests: old saves must get defaults for fields added later.
export function mergeSettings(saved) {
  return {
    ...structuredClone(DEFAULT_SETTINGS),
    ...(saved || {}),
    reader: { ...DEFAULT_SETTINGS.reader, ...(saved?.reader || {}) },
  };
}

function markChanged() {
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => db.setKv('lastChangeAt', Date.now()), 400);
}

export const state = {
  books: new Map(),
  categories: [],
  roots: new Map(),
  settings: mergeSettings(null),

  async load() {
    const [books, categories, roots, settings] = await Promise.all([
      db.getAll('books'),
      db.getAll('categories'),
      db.getAll('roots'),
      db.getKv('settings'),
    ]);
    this.books = new Map(books.map((book) => [book.id, book]));
    this.categories = categories;
    if (!categories.some((category) => category.id === FAVORITES_ID)) {
      const favorites = { id: FAVORITES_ID, name: 'Favorites', builtin: true, createdAt: Date.now() };
      await db.put('categories', favorites);
      this.categories.push(favorites);
    }
    this.roots = new Map(roots.map((root) => [root.id, root]));
    this.settings = mergeSettings(settings);
  },

  onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  emit(topic) {
    listeners.forEach((listener) => listener(topic));
  },

  // For data stored outside this module (annotations, assets): marks a change for the backup reminder.
  touch(topic) {
    markChanged();
    this.emit(topic);
  },

  sortedCategories() {
    return [...this.categories].sort((a, b) => (Number(b.builtin || 0) - Number(a.builtin || 0))
      || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  },

  categoryName(id) {
    return this.categories.find((category) => category.id === id)?.name || null;
  },

  async saveBooks(books, { silent = false } = {}) {
    if (!books.length) return;
    await db.putMany('books', books);
    books.forEach((book) => this.books.set(book.id, book));
    markChanged();
    if (!silent) this.emit('books');
  },

  async updateBook(id, patch, options) {
    const existing = this.books.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch };
    await this.saveBooks([updated], options);
    return updated;
  },

  async deleteBooks(ids) {
    if (!ids.length) return;
    await db.removeMany('books', ids);
    await db.removeMany('covers', ids);
    await db.removeMany('locations', ids);
    await db.removeByIndex('annotations', 'bookId', ids);
    ids.forEach((id) => this.books.delete(id));
    markChanged();
    this.emit('books');
  },

  async saveCategory(category) {
    await db.put('categories', category);
    const index = this.categories.findIndex((item) => item.id === category.id);
    if (index >= 0) this.categories[index] = category;
    else this.categories.push(category);
    markChanged();
    this.emit('categories');
  },

  /** Id of the category with this name (case ignored), creating it when there is none yet. */
  async findOrCreateCategory(name) {
    const wanted = name.toLowerCase();
    const existing = this.categories.find((category) => category.name.toLowerCase() === wanted);
    if (existing) return existing.id;
    const category = { id: uid(), name, builtin: false, createdAt: Date.now() };
    await this.saveCategory(category);
    return category.id;
  },

  async deleteCategory(id) {
    const affected = [...this.books.values()]
      .filter((book) => book.categoryId === id)
      .map((book) => ({ ...book, categoryId: null }));
    await this.saveBooks(affected, { silent: true });
    await db.remove('categories', id);
    this.categories = this.categories.filter((category) => category.id !== id);
    markChanged();
    this.emit('categories');
  },

  async saveRoot(root) {
    await db.put('roots', root);
    this.roots.set(root.id, root);
    markChanged();
    this.emit('roots');
  },

  async deleteRoot(id) {
    const bookIds = [...this.books.values()].filter((book) => book.rootId === id).map((book) => book.id);
    await this.deleteBooks(bookIds);
    await db.remove('roots', id);
    this.roots.delete(id);
    markChanged();
    this.emit('roots');
  },

  async setSettings(patch) {
    this.settings = mergeSettings({ ...this.settings, ...patch });
    await db.setKv('settings', this.settings);
    markChanged();
    this.emit('settings');
  },

  async setReaderSettings(patch) {
    await this.setSettings({ reader: { ...this.settings.reader, ...patch } });
  },
};
