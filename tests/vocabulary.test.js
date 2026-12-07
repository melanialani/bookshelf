import { suite, test, assert } from './harness.js';
import {
  wordId, newVocabularyItem, flashcardOrder, vocabularyToCsv,
} from '../js/vocabulary.js';

suite('vocabulary');

test('newVocabularyItem fills defaults and the book', 'positive', () => {
  const item = newVocabularyItem({ word: ' Study ', book: { id: 'b1', title: 'Maps' } }, 1000);
  assert.equal(item.id, 'study');
  assert.equal(item.word, 'Study');
  assert.equal(item.bookTitle, 'Maps');
  assert.equal(item.known, false);
  assert.equal(item.reviewCount, 0);
  assert.equal(item.addedAt, 1000);
});

test('newVocabularyItem refuses a missing word', 'negative', () => {
  assert.throws(() => newVocabularyItem({ word: '  ' }), /Missing word/);
  assert.throws(() => newVocabularyItem({}), /Missing word/);
  assert.equal(wordId(null), '');
});

test('flashcardOrder puts unknown, least recently reviewed words first', 'positive', () => {
  const items = [
    { id: 'a', known: true, reviewedAt: 1 },
    { id: 'b', known: false, reviewedAt: 50 },
    { id: 'c', known: false, reviewedAt: null },
  ];
  assert.deepEqual(flashcardOrder(items).map((item) => item.id), ['c', 'b', 'a']);
  assert.equal(items[0].id, 'a', 'does not change the original list');
});

test('vocabularyToCsv escapes commas, quotes and new lines', 'negative', () => {
  const csv = vocabularyToCsv([{
    word: 'say',
    pos: 'verb',
    definition: 'utter "words", aloud',
    sentence: 'Line 1\nLine 2',
    bookTitle: '',
    known: true,
    addedAt: new Date(2026, 11, 7, 1).getTime(), // 1 a.m. local: still Dec 6 in UTC for Asia
  }]);
  const [header, row] = csv.split('\n');
  assert.equal(header, 'Word,Part of speech,Definition,Sentence,Book,Known,Added');
  assert.equal(row, 'say,verb,"utter ""words"", aloud","Line 1');
  assert.ok(csv.endsWith('Line 2",,yes,2026-12-07'), 'local date, not UTC');
});

test('vocabularyToCsv with no words has only the header', 'negative', () => {
  assert.equal(vocabularyToCsv([]).split('\n').length, 1);
});
