// Saved dictionary words (store "vocabulary"), reviewed as flashcards and exported as CSV.
// A record: { id (= lowercase word), word, pos, definition, sentence, bookId, bookTitle,
//             addedAt, reviewedAt, reviewCount, known }

import * as db from './db.js';
import { state } from './state.js';
import { dayKey } from './format.js';

// ---------- Pure helpers (unit-tested) ----------

export const wordId = (word) => String(word || '').trim().toLowerCase();

export function newVocabularyItem({ word, pos = '', definition = '', sentence = '', book = null }, now = Date.now()) {
  if (!wordId(word)) throw new Error('Missing word.');
  return {
    id: wordId(word),
    word: word.trim(),
    pos,
    definition,
    sentence,
    bookId: book?.id || null,
    bookTitle: book?.title || '',
    addedAt: now,
    reviewedAt: null,
    reviewCount: 0,
    known: false,
  };
}

// Words still being learned come first; within each group, the least recently reviewed first.
export function flashcardOrder(items) {
  return [...items].sort((a, b) => Number(a.known) - Number(b.known) || (a.reviewedAt || 0) - (b.reviewedAt || 0));
}

const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function vocabularyToCsv(items) {
  const header = ['Word', 'Part of speech', 'Definition', 'Sentence', 'Book', 'Known', 'Added'];
  const rows = items.map((item) => [
    item.word, item.pos, item.definition, item.sentence, item.bookTitle, item.known ? 'yes' : 'no',
    dayKey(item.addedAt),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

// ---------- Storage ----------

export const listVocabulary = async () => (await db.getAll('vocabulary')).sort((a, b) => b.addedAt - a.addedAt);

// Every write goes through here so the library knows something changed (backup reminder).
async function storeItem(item) {
  await db.put('vocabulary', item);
  state.touch('vocabulary');
  return item;
}

export const saveWord = (fields) => storeItem(newVocabularyItem(fields));

/** Puts back an item exactly as it was (Undo after removing). */
export const restoreWord = (item) => storeItem(item);

export async function removeWord(word) {
  await db.remove('vocabulary', wordId(word));
  state.touch('vocabulary');
}

export const recordReview = (item, known) => storeItem({
  ...item, known, reviewedAt: Date.now(), reviewCount: (item.reviewCount || 0) + 1,
});

export const getWord = (word) => db.get('vocabulary', wordId(word));
