import { suite, test, assert } from './harness.js';
import { validateBackup, planMerge, BACKUP_FORMAT } from '../js/backup.js';

suite('backup');

const payload = (extra = {}) => ({
  app: 'web-reader', format: BACKUP_FORMAT, books: [], ...extra,
});
const current = (extra = {}) => ({
  books: new Map(), categories: [], rootIds: new Set(), annotationIds: new Set(), assetIds: new Set(), vocabulary: new Map(), readingDays: new Map(), ...extra,
});

test('accepts current and older backup formats', 'positive', () => {
  validateBackup(payload());
  validateBackup(payload({ format: 1 }));
});

test('rejects files from another app or without books', 'negative', () => {
  assert.throws(() => validateBackup({ app: 'other', format: 2, books: [] }), /not a Bookshelf backup/);
  assert.throws(() => validateBackup({ app: 'web-reader', format: 2 }), /not a Bookshelf backup/);
  assert.throws(() => validateBackup(null), /not a Bookshelf backup/);
});

test('rejects unknown and newer formats', 'negative', () => {
  assert.throws(() => validateBackup(payload({ format: undefined })), /damaged/);
  assert.throws(() => validateBackup(payload({ format: BACKUP_FORMAT + 1 })), /newer version/);
});

test('merge maps categories by name and adds new ones', 'positive', () => {
  const plan = planMerge(current({ categories: [{ id: 'c-local', name: 'Sci-Fi' }] }), payload({
    categories: [{ id: 'c-old', name: 'sci-fi' }, { id: 'c-new', name: 'History' }],
    books: [{ id: 'b1', categoryId: 'c-old' }, { id: 'b2', categoryId: 'c-new' }],
  }));
  assert.deepEqual(plan.categories.map((c) => c.id), ['c-new']);
  assert.equal(plan.books.find((b) => b.id === 'b1').categoryId, 'c-local');
  assert.equal(plan.books.find((b) => b.id === 'b2').categoryId, 'c-new');
});

test('merge keeps the newer reading progress', 'positive', () => {
  const books = new Map([
    ['b1', { id: 'b1', progress: 0.2, lastReadAt: 100, categoryId: null }],
    ['b2', { id: 'b2', progress: 0.9, lastReadAt: 500, categoryId: null }],
  ]);
  const plan = planMerge(current({ books }), payload({
    books: [{ id: 'b1', progress: 0.6, lastReadAt: 200 }, { id: 'b2', progress: 0.1, lastReadAt: 300 }],
  }));
  assert.equal(plan.books.find((b) => b.id === 'b1').progress, 0.6);
  assert.equal(plan.books.find((b) => b.id === 'b2').progress, 0.9);
});

test('merge skips existing roots, notes and assets, and unlinks roots', 'negative', () => {
  const plan = planMerge(current({ rootIds: new Set(['r1']), annotationIds: new Set(['a1']), assetIds: new Set(['f1']) }), payload({
    roots: [{ id: 'r1' }, { id: 'r2', handle: { fake: true } }],
    annotations: [{ id: 'a1' }, { id: 'a2' }],
    assets: [{ id: 'f1' }, { id: 'f2' }],
  }));
  assert.deepEqual(plan.roots, [{ id: 'r2', handle: null }]);
  assert.deepEqual(plan.annotations.map((a) => a.id), ['a2']);
  assert.deepEqual(plan.assets.map((a) => a.id), ['f2']);
});

test('merge drops a category reference the backup does not define', 'negative', () => {
  const plan = planMerge(current(), payload({ books: [{ id: 'b1', categoryId: 'ghost' }] }));
  assert.equal(plan.books[0].categoryId, null);
});

test('merge keeps the more recently reviewed word', 'positive', () => {
  const vocabulary = new Map([
    ['old', { id: 'old', reviewedAt: 100 }],
    ['fresh', { id: 'fresh', reviewedAt: 900 }],
  ]);
  const plan = planMerge(current({ vocabulary }), payload({
    vocabulary: [{ id: 'old', reviewedAt: 200 }, { id: 'fresh', reviewedAt: null }, { id: 'new', reviewedAt: null }],
  }));
  assert.deepEqual(plan.vocabulary.map((item) => item.id), ['old', 'new']);
});

test('merge keeps the longer reading day instead of adding them', 'positive', () => {
  const readingDays = new Map([['d|b1', { id: 'd|b1', ms: 500 }], ['d|b2', { id: 'd|b2', ms: 900 }]]);
  const plan = planMerge(current({ readingDays }), payload({
    readingDays: [{ id: 'd|b1', ms: 800 }, { id: 'd|b2', ms: 300 }, { id: 'e|b1', ms: 10 }],
  }));
  assert.deepEqual(plan.readingDays, [{ id: 'd|b1', ms: 800 }, { id: 'e|b1', ms: 10 }]);
});

test('an older backup without words or statistics still merges', 'negative', () => {
  const old = payload({ format: 2, books: [{ id: 'b1' }] });
  validateBackup(old);
  const plan = planMerge(current({ vocabulary: new Map([['w', { id: 'w' }]]) }), old);
  assert.deepEqual(plan.vocabulary, []);
  assert.deepEqual(plan.readingDays, []);
  assert.equal(plan.books.length, 1);
});

test('merge brings the finish date along with newer progress', 'positive', () => {
  const books = new Map([['b1', { id: 'b1', status: 'reading', lastReadAt: 100, categoryId: null }]]);
  const plan = planMerge(current({ books }), payload({
    books: [{ id: 'b1', status: 'finished', finishedAt: 500, lastReadAt: 500 }],
  }));
  assert.equal(plan.books[0].finishedAt, 500);
});

test('merge from an older backup without finish dates sets none', 'negative', () => {
  const books = new Map([['b1', { id: 'b1', status: 'reading', lastReadAt: 100, categoryId: null }]]);
  const plan = planMerge(current({ books }), payload({ format: 2, books: [{ id: 'b1', status: 'finished', lastReadAt: 500 }] }));
  assert.equal(plan.books[0].finishedAt, null);
});
