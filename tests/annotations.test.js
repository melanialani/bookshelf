import { suite, test, assert } from './harness.js';
import {
  addAnnotation, updateAnnotation, deleteAnnotation, listAnnotations, validateAnnotation, bookmarkOnPage, annotationsToMarkdown, isMark,
} from '../js/annotations.js';
import { state } from '../js/state.js';

suite('annotations');

const mark = (fields = {}) => ({
  bookId: 'b1', type: 'highlight', cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:5)', text: 'Hello', color: 'yellow', position: 0.1, ...fields,
});

test('add, list (sorted by position), update and delete', 'positive', async () => {
  await addAnnotation(mark({ position: 0.5, text: 'Later' }));
  const first = await addAnnotation(mark({ position: 0.1, text: 'Earlier' }));
  await addAnnotation(mark({ bookId: 'other' }));
  let list = await listAnnotations('b1');
  assert.deepEqual(list.map((item) => item.text), ['Earlier', 'Later']);

  await updateAnnotation(first, { note: 'Remember this', color: 'blue' });
  list = await listAnnotations('b1');
  assert.equal(list[0].note, 'Remember this');
  assert.equal(list[0].color, 'blue');

  await deleteAnnotation(first.id);
  assert.equal((await listAnnotations('b1')).length, 1);
});

test('invalid annotations are refused', 'negative', async () => {
  assert.equal(validateAnnotation(mark({ bookId: null })), 'Missing book.');
  assert.ok(/Unknown annotation type/.test(validateAnnotation(mark({ type: 'scribble' }))));
  assert.equal(validateAnnotation(mark({ cfi: '' })), 'Missing position.');
  await assert.rejects(() => addAnnotation(mark({ type: 'scribble' })), /Unknown/);
  assert.equal((await listAnnotations('b1')).length, 0);
});

test('removing a book removes its annotations', 'positive', async () => {
  await state.saveBooks([{ id: 'b1', title: 'T', authors: [], categoryId: null }]);
  await addAnnotation(mark());
  await state.deleteBooks(['b1']);
  assert.equal((await listAnnotations('b1')).length, 0);
});

test('bookmarkOnPage finds a bookmark inside the page range', 'positive', () => {
  const compare = (a, b) => a - b;
  const bookmarks = [{ id: 'x', cfi: 5 }, { id: 'y', cfi: 20 }];
  assert.equal(bookmarkOnPage(bookmarks, 10, 25, compare).id, 'y');
});

test('bookmarkOnPage returns null when no bookmark is on the page', 'negative', () => {
  const compare = (a, b) => a - b;
  assert.equal(bookmarkOnPage([{ cfi: 5 }], 10, 20, compare), null);
  assert.equal(bookmarkOnPage([], 10, 20, compare), null);
});

test('markdown export groups by chapter and includes notes', 'positive', () => {
  const markdown = annotationsToMarkdown({ title: 'Dune', authors: ['Frank Herbert'] }, [
    { type: 'highlight', text: 'Fear is the mind-killer.', chapter: 'Chapter 1', position: 0.1, note: 'Litany', createdAt: 1 },
    { type: 'bookmark', text: 'Arrakis', chapter: 'Chapter 2', position: 0.3, createdAt: 2 },
  ]);
  assert.ok(markdown.startsWith('# Dune\n*Frank Herbert*'));
  assert.ok(markdown.includes('## Chapter 1\n\n> Fear is the mind-killer.\n\n**Note:** Litany'));
  assert.ok(markdown.includes('## Chapter 2\n\n🔖 Bookmark: Arrakis'));
});

test('markdown export of a book without annotations has only the title', 'negative', () => {
  assert.equal(annotationsToMarkdown({ title: 'Empty', authors: [] }, []), '# Empty\n');
});

test('isMark is true for highlights and underlines only', 'positive', () => {
  assert.ok(isMark({ type: 'highlight' }));
  assert.ok(isMark({ type: 'underline' }));
  assert.ok(!isMark({ type: 'bookmark' }));
});
