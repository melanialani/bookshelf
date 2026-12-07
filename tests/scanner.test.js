import { suite, test, assert } from './harness.js';
import {
  scanEntries, preparedInOrder, subfolderOf, applyFolderCategories,
} from '../js/scanner.js';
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

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('preparedInOrder keeps the original order when later items finish first', 'positive', async () => {
  const delays = [40, 5, 20, 1, 10];
  const order = [];
  for await (const result of preparedInOrder(delays, 3, async (ms) => { await sleep(ms); return ms; })) order.push(result.value);
  assert.deepEqual(order, delays);
});

test('preparedInOrder runs at most `limit` items at once', 'positive', async () => {
  let running = 0;
  let highest = 0;
  const work = async () => {
    running += 1;
    highest = Math.max(highest, running);
    await sleep(5);
    running -= 1;
  };
  for await (const result of preparedInOrder([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, work)) assert.ok(!result.error);
  assert.equal(highest, 4);
});

test('preparedInOrder passes an error through without stopping the rest', 'negative', async () => {
  const results = [];
  const work = async (n) => {
    if (n === 2) throw new Error('broken file');
    return n;
  };
  for await (const result of preparedInOrder([1, 2, 3], 2, work)) results.push(result.error ? result.error.message : result.value);
  assert.deepEqual(results, [1, 'broken file', 3]);
});

test('preparedInOrder with no items yields nothing', 'negative', async () => {
  let count = 0;
  for await (const result of preparedInOrder([], 4, async () => 1)) count += result ? 1 : 0;
  assert.equal(count, 0);
});

test('a scan with many files still finds each duplicate once', 'negative', async () => {
  const root = await makeRoot();
  const files = await Promise.all([1, 2, 3, 4, 5].map((n) => makeEpub({ title: `Book ${n}`, identifier: `urn:same:${n}` })));
  const copy = new File([files[0]], 'copy-of-book-1.epub');
  const entries = [...files, copy].map((file, index) => ({ path: `dir${index}/${file.name}`, file }));
  const stats = await scanEntries(root, entries);
  assert.equal(stats.added, 5);
  assert.equal(stats.duplicates, 1);
  assert.equal(state.books.size, 5);
});

// ---------- Categories from subfolders ----------

const categoryOfTitle = (title) => {
  const book = [...state.books.values()].find((item) => item.title === title);
  return state.categoryName(book.categoryId);
};

test('subfolderOf returns the folder part of a relative path', 'positive', async () => {
  assert.equal(subfolderOf('Fiction/Fantasy/a.epub'), 'Fiction/Fantasy');
  assert.equal(subfolderOf('Novel/b.epub'), 'Novel');
});

test('subfolderOf of a file directly in the folder is empty', 'negative', async () => {
  assert.equal(subfolderOf('a.epub'), '');
  assert.equal(subfolderOf(''), '');
});

test('categoryFromFolders puts new books in a category named after the full subfolder path', 'positive', async () => {
  const root = await makeRoot();
  const entries = [
    { path: 'Fiction/Fantasy/Dragon.epub', file: await makeEpub({ title: 'Dragon' }) },
    { path: 'Fiction/Fantasy/Elf.epub', file: await makeEpub({ title: 'Elf' }) },
    { path: 'Fiction/Crime.epub', file: await makeEpub({ title: 'Crime' }) },
    { path: 'Loose.epub', file: await makeEpub({ title: 'Loose' }) },
  ];
  await scanEntries(root, entries, { categoryFromFolders: true });
  assert.equal(categoryOfTitle('Dragon'), 'Fiction/Fantasy');
  assert.equal(categoryOfTitle('Elf'), 'Fiction/Fantasy');
  assert.equal(categoryOfTitle('Crime'), 'Fiction');
  assert.equal(categoryOfTitle('Loose'), null, 'a book directly in the folder gets no category');
  assert.equal(state.categories.filter((category) => category.name === 'Fiction/Fantasy').length, 1, 'one category per subfolder');
});

test('categoryFromFolders reuses an existing category with the same name, case ignored', 'positive', async () => {
  const root = await makeRoot();
  await state.saveCategory({ id: 'mine', name: 'novel', builtin: false, createdAt: Date.now() });
  const before = state.categories.length;
  await scanEntries(root, [{ path: 'Novel/A.epub', file: await makeEpub({ title: 'A' }) }], { categoryFromFolders: true });
  assert.equal([...state.books.values()][0].categoryId, 'mine');
  assert.equal(state.categories.length, before, 'no duplicate category');
});

test('a subfolder named Favorites goes to the built-in Favorites', 'positive', async () => {
  const root = await makeRoot();
  await scanEntries(root, [{ path: 'favorites/A.epub', file: await makeEpub({ title: 'A' }) }], { categoryFromFolders: true });
  assert.equal([...state.books.values()][0].categoryId, 'fav');
});

test('the folder setting makes later rescans use subfolders too', 'positive', async () => {
  const root = { ...(await makeRoot()), categoryFromFolders: true };
  await state.saveRoot(root);
  await scanEntries(root, [{ path: 'History/Rome.epub', file: await makeEpub({ title: 'Rome' }) }]);
  assert.equal(categoryOfTitle('Rome'), 'History');
});

test('a folder without the setting (old records) does not create categories', 'negative', async () => {
  const root = await makeRoot();
  const before = state.categories.length;
  await scanEntries(root, [{ path: 'History/Rome.epub', file: await makeEpub({ title: 'Rome' }) }]);
  assert.equal(categoryOfTitle('Rome'), null);
  assert.equal(state.categories.length, before);
});

test('a rescan with subfolder categories keeps the category of known books, even after a move', 'negative', async () => {
  const root = await makeRoot();
  const file = await makeEpub({ title: 'Kept' });
  await scanEntries(root, [{ path: 'Old/Kept.epub', file }], { categoryId: 'fav' });
  await scanEntries(root, [{ path: 'New/Kept.epub', file }], { categoryFromFolders: true });
  const [book] = state.books.values();
  assert.equal(book.path, 'New/Kept.epub');
  assert.equal(book.categoryId, 'fav');
  assert.ok(!state.categories.some((category) => category.name === 'New'), 'no category made for a known book');
});

test('applyFolderCategories sorts only books without a category', 'positive', async () => {
  const root = await makeRoot();
  await scanEntries(root, [
    { path: 'Poetry/Verse.epub', file: await makeEpub({ title: 'Verse' }) },
    { path: 'Poetry/Loved.epub', file: await makeEpub({ title: 'Loved' }) },
    { path: 'Top.epub', file: await makeEpub({ title: 'Top' }) },
  ]);
  const loved = [...state.books.values()].find((book) => book.title === 'Loved');
  await state.updateBook(loved.id, { categoryId: 'fav' });
  const sorted = await applyFolderCategories(root);
  assert.equal(sorted, 1);
  assert.equal(categoryOfTitle('Verse'), 'Poetry');
  assert.equal(categoryOfTitle('Loved'), 'Favorites', 'a book with a category keeps it');
  assert.equal(categoryOfTitle('Top'), null, 'a book directly in the folder stays without category');
});

test('applyFolderCategories leaves books of other folders alone', 'negative', async () => {
  const mine = await makeRoot('mine');
  const other = await makeRoot('other');
  await scanEntries(other, [{ path: 'Poetry/Other.epub', file: await makeEpub({ title: 'Other' }) }]);
  const sorted = await applyFolderCategories(mine);
  assert.equal(sorted, 0);
  assert.equal(categoryOfTitle('Other'), null);
});
