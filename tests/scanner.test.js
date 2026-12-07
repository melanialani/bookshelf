import { suite, test, assert } from './harness.js';
import { scanEntries } from '../js/scanner.js';
import { state } from '../js/state.js';
import { makeEpub, notAnEpub } from './fixtures.js';

suite('scanner');

async function makeRoot(id = 'root-a') {
  const root = { id, name: id, mode: 'folder', addedAt: Date.now() };
  await state.saveRoot(root);
  return root;
}

test('adds new books with the chosen category', 'positive', async () => {
  const root = await makeRoot();
  const files = [await makeEpub({ title: 'One' }), await makeEpub({ title: 'Two' })];
  const stats = await scanEntries(root, files.map((file) => ({ path: `books/${file.name}`, file })), { categoryId: 'fav' });
  assert.equal(stats.added, 2);
  assert.equal(state.books.size, 2);
  assert.ok([...state.books.values()].every((book) => book.categoryId === 'fav' && book.status === 'unread'));
});

test('a second scan leaves known books unchanged', 'positive', async () => {
  const root = await makeRoot();
  const entries = [{ path: 'a.epub', file: await makeEpub({ title: 'Same' }) }];
  await scanEntries(root, entries);
  const stats = await scanEntries(root, entries);
  assert.equal(stats.added, 0);
  assert.equal(stats.unchanged, 1);
});

test('a moved file is relinked and keeps progress and category', 'positive', async () => {
  const oldRoot = await makeRoot('old');
  const file = await makeEpub({ title: 'Mover' });
  await scanEntries(oldRoot, [{ path: 'x/Mover.epub', file }], { categoryId: 'fav' });
  const [book] = state.books.values();
  await state.updateBook(book.id, { progress: 0.4, cfi: 'epubcfi(/6/4)', status: 'reading' });

  const newRoot = await makeRoot('new');
  const stats = await scanEntries(newRoot, [{ path: 'y/Mover.epub', file }]);
  const moved = state.books.get(book.id);
  assert.equal(stats.relinked, 1);
  assert.equal(moved.rootId, 'new');
  assert.equal(moved.path, 'y/Mover.epub');
  assert.equal(moved.progress, 0.4);
  assert.equal(moved.categoryId, 'fav');
});

test('books not found in a full rescan are marked missing', 'negative', async () => {
  const root = await makeRoot();
  await scanEntries(root, [{ path: 'gone.epub', file: await makeEpub({ title: 'Gone' }) }]);
  const stats = await scanEntries(root, [], { fullRescan: true });
  assert.equal(stats.missing, 1);
  assert.ok([...state.books.values()][0].missing);
});

test('broken files are reported, valid ones still added', 'negative', async () => {
  const root = await makeRoot();
  const stats = await scanEntries(root, [
    { path: 'broken.epub', file: notAnEpub() },
    { path: 'ok.epub', file: await makeEpub({ title: 'Fine' }) },
  ]);
  assert.equal(stats.failed, 1);
  assert.equal(stats.failures[0].path, 'broken.epub');
  assert.equal(stats.added, 1);
});

test('the same file twice in one scan counts as a duplicate', 'negative', async () => {
  const root = await makeRoot();
  const file = await makeEpub({ title: 'Twin' });
  const stats = await scanEntries(root, [{ path: 'a/Twin.epub', file }, { path: 'b/Twin.epub', file }]);
  assert.equal(stats.added, 1);
  assert.equal(stats.duplicates, 1);
});

test('a cancelled scan does not mark books missing', 'negative', async () => {
  const root = await makeRoot();
  await scanEntries(root, [{ path: 'keep.epub', file: await makeEpub({ title: 'Keep' }) }]);
  const controller = new AbortController();
  controller.abort();
  const stats = await scanEntries(root, [], { signal: controller.signal });
  assert.ok(stats.cancelled);
  assert.equal(stats.missing, 0);
  assert.ok(![...state.books.values()][0].missing);
});
