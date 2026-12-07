// Highlights, underlines, notes, and bookmarks (store "annotations").

import * as db from './db.js';
import { state, uid } from './state.js';

export const ANNOTATION_TYPES = ['highlight', 'underline', 'bookmark'];
const MARK_TYPES = ['highlight', 'underline'];

export const isMark = (annotation) => MARK_TYPES.includes(annotation.type);

// ---------- Pure ----------

export function validateAnnotation(annotation) {
  if (!annotation.bookId) return 'Missing book.';
  if (!ANNOTATION_TYPES.includes(annotation.type)) return `Unknown annotation type "${annotation.type}".`;
  if (!annotation.cfi) return 'Missing position.';
  return null;
}

export const sortByPosition = (annotations) => [...annotations]
  .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.createdAt - b.createdAt);

// The first bookmark whose position lies on the current page, using a CFI comparator.
export function bookmarkOnPage(bookmarks, startCfi, endCfi, compare) {
  return bookmarks.find((bookmark) => compare(bookmark.cfi, startCfi) >= 0 && compare(bookmark.cfi, endCfi) <= 0) || null;
}

const quote = (text) => text.split('\n').map((line) => `> ${line}`).join('\n');

export function annotationsToMarkdown(book, annotations) {
  const lines = [`# ${book.title}`];
  if (book.authors?.length) lines.push(`*${book.authors.join(', ')}*`);
  let chapter = null;
  sortByPosition(annotations).forEach((item) => {
    if ((item.chapter || '') !== chapter) {
      chapter = item.chapter || '';
      lines.push('', `## ${chapter || 'Untitled section'}`);
    }
    lines.push('');
    if (item.type === 'bookmark') lines.push(`🔖 Bookmark${item.text ? `: ${item.text}` : ''}`);
    else lines.push(quote(item.text || ''));
    if (item.note) lines.push('', `**Note:** ${item.note}`);
  });
  return `${lines.join('\n')}\n`;
}

// ---------- Storage ----------

export async function listAnnotations(bookId) {
  return sortByPosition(await db.getAllByIndex('annotations', 'bookId', bookId));
}

export async function addAnnotation(fields) {
  const error = validateAnnotation(fields);
  if (error) throw new Error(error);
  const now = Date.now();
  const annotation = {
    id: uid(), color: null, note: '', text: '', chapter: '', position: null, ...fields, createdAt: now, updatedAt: now,
  };
  await db.put('annotations', annotation);
  state.touch('annotations');
  return annotation;
}

export async function updateAnnotation(annotation, patch) {
  const updated = { ...annotation, ...patch, updatedAt: Date.now() };
  await db.put('annotations', updated);
  state.touch('annotations');
  return updated;
}

export async function deleteAnnotation(id) {
  await db.remove('annotations', id);
  state.touch('annotations');
}
