import { suite, test, assert } from './harness.js';
import {
  readLinkFromHash, shelfmasterBookIdFromHash, fileNameFromDisposition, findLibraryBook,
} from '../js/open-link.js';

suite('open-link');

const FILE_URL = 'http://localhost:4005/api/reader-file/abc123';

test('reads the file URL from a #read= hash', 'positive', () => {
  assert.equal(readLinkFromHash(`#read=${encodeURIComponent(FILE_URL)}`), FILE_URL);
});

test('ignores a missing, empty or non-http link', 'negative', () => {
  assert.equal(readLinkFromHash(''), null);
  assert.equal(readLinkFromHash('#read='), null);
  assert.equal(readLinkFromHash('#other=1'), null);
  assert.equal(readLinkFromHash(`#read=${encodeURIComponent('javascript:alert(1)')}`), null);
  assert.equal(readLinkFromHash('#read=not%20a%20url'), null);
});

test('reads the Shelfmaster book id from a #shelfmaster= hash', 'positive', () => {
  assert.equal(shelfmasterBookIdFromHash('#shelfmaster=42'), 42);
  assert.equal(shelfmasterBookIdFromHash('shelfmaster=7'), 7);
});

test('ignores a missing, empty or non-numeric Shelfmaster book id', 'negative', () => {
  assert.equal(shelfmasterBookIdFromHash(''), null);
  assert.equal(shelfmasterBookIdFromHash('#shelfmaster='), null);
  assert.equal(shelfmasterBookIdFromHash('#shelfmaster=0'), null);
  assert.equal(shelfmasterBookIdFromHash('#shelfmaster=-3'), null);
  assert.equal(shelfmasterBookIdFromHash('#shelfmaster=12abc'), null);
  assert.equal(shelfmasterBookIdFromHash('#shelfmaster=1.5'), null);
  assert.equal(shelfmasterBookIdFromHash(`#read=${encodeURIComponent(FILE_URL)}`), null);
});

test('reads the file name from Content-Disposition', 'positive', () => {
  assert.equal(fileNameFromDisposition("inline; filename*=UTF-8''Sh%C5%8Dgun%20Vol%201.epub"), 'Shōgun Vol 1.epub');
  assert.equal(fileNameFromDisposition('attachment; filename="plain.epub"'), 'plain.epub');
});

test('no or unusable Content-Disposition gives no name', 'negative', () => {
  assert.equal(fileNameFromDisposition(null), null);
  assert.equal(fileNameFromDisposition('inline'), null);
});

const books = [
  { id: 'b1', fileName: 'a.epub' },
  { id: 'b2', fileName: 'b.epub' },
  { id: 'b3', fileName: 'twin.epub' },
  { id: 'b4', fileName: 'twin.epub' },
];

test('finds the library book by id, then by unique file name', 'positive', () => {
  assert.equal(findLibraryBook(books, { id: 'b2', fileName: 'a.epub' }).id, 'b2');
  assert.equal(findLibraryBook(books, { id: 'edited', fileName: 'a.epub' }).id, 'b1');
});

test('unknown book or ambiguous file name finds nothing', 'negative', () => {
  assert.equal(findLibraryBook(books, { id: 'zz', fileName: 'none.epub' }), null);
  assert.equal(findLibraryBook(books, { id: 'zz', fileName: 'twin.epub' }), null);
  assert.equal(findLibraryBook(books, { id: 'zz', fileName: null }), null);
  assert.equal(findLibraryBook([], { id: 'b1', fileName: 'a.epub' }), null);
});
