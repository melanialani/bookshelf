import { suite, test, assert } from './harness.js';
import { readEpubMetadata, computeBookId } from '../js/epub-meta.js';
import { makeEpub, notAnEpub } from './fixtures.js';

suite('epub-meta');

test('reads title, author, tags, series and description', 'positive', async () => {
  const file = await makeEpub({
    title: 'The Hobbit',
    author: 'John Tolkien',
    tags: ['Fantasy', 'Classic'],
    series: 'Middle-earth',
    seriesIndex: 1,
    description: 'A hobbit goes on an adventure.',
  });
  const meta = await readEpubMetadata(file, { withCover: false });
  assert.equal(meta.title, 'The Hobbit');
  assert.deepEqual(meta.authors, ['John Tolkien']);
  assert.equal(meta.authorSort, 'Tolkien, John');
  assert.deepEqual(meta.tags, ['Fantasy', 'Classic']);
  assert.equal(meta.series, 'Middle-earth');
  assert.equal(meta.seriesIndex, 1);
  assert.equal(meta.description, 'A hobbit goes on an adventure.');
  assert.equal(meta.coverBlob, null);
});

test('makes a small cover thumbnail (EPUB 3 and EPUB 2 covers)', 'positive', async () => {
  for (const cover of ['epub3', 'epub2']) {
    // eslint-disable-next-line no-await-in-loop
    const meta = await readEpubMetadata(await makeEpub({ cover }));
    assert.ok(meta.coverBlob, `${cover} cover missing`);
    assert.ok(meta.coverBlob.size < 30000, `${cover} thumbnail too large: ${meta.coverBlob.size}`);
  }
});

test('no cover in the book gives no thumbnail', 'negative', async () => {
  const meta = await readEpubMetadata(await makeEpub({ cover: null }));
  assert.equal(meta.coverBlob, null);
});

test('falls back to the file name when the title is missing', 'negative', async () => {
  const meta = await readEpubMetadata(await makeEpub({ omitTitle: true, fileName: 'Untitled-Draft.epub' }), { withCover: false });
  assert.equal(meta.title, 'Untitled-Draft');
});

test('rejects an EPUB without container.xml', 'negative', async () => {
  const file = await makeEpub({ omitContainer: true });
  await assert.rejects(() => readEpubMetadata(file), /container\.xml/);
});

test('rejects a file that is not a ZIP', 'negative', async () => {
  await assert.rejects(() => readEpubMetadata(notAnEpub()));
});

test('book id is stable and depends on file size', 'positive', () => {
  const meta = { identifier: 'urn:isbn:1', title: 'A', authors: ['B'] };
  assert.equal(computeBookId(meta, 100), computeBookId({ ...meta }, 100));
  assert.ok(computeBookId(meta, 100) !== computeBookId(meta, 101));
});
