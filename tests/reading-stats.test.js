import { suite, test, assert } from './harness.js';
import {
  IDLE_LIMIT_MS, daysBefore, countedGap, addReading, dailyTotals, readingStreak, bookTotals, summarize,
  goalProgress, booksFinishedIn,
} from '../js/reading-stats.js';

suite('reading-stats');

const TODAY = new Date(2026, 11, 7, 9).getTime();
const MINUTE = 60_000;
const day = (offset, bookId, ms, pages = 0) => ({
  date: daysBefore(TODAY, offset), bookId, ms, pages,
});

test('daysBefore counts calendar days', 'positive', () => {
  assert.equal(daysBefore(TODAY, 0), '2026-12-07');
  assert.equal(daysBefore(TODAY, 7), '2026-11-30');
  assert.equal(daysBefore(new Date(2026, 0, 1, 0, 30).getTime(), 1), '2025-12-31');
});

test('countedGap is never negative and never above the idle limit', 'negative', () => {
  assert.equal(countedGap(-500), 0);
  assert.equal(countedGap(30_000), 30_000);
  assert.equal(countedGap(IDLE_LIMIT_MS * 10), IDLE_LIMIT_MS);
});

test('addReading creates and adds to a day record', 'positive', () => {
  const first = addReading(null, {
    date: '2026-12-07', bookId: 'b1', ms: 1000, pages: 2,
  });
  assert.deepEqual(first, {
    id: '2026-12-07|b1', date: '2026-12-07', bookId: 'b1', ms: 1000, pages: 2,
  });
  assert.equal(addReading(first, { date: '2026-12-07', bookId: 'b1', ms: 500 }).ms, 1500);
});

test('dailyTotals includes days without reading, oldest first', 'positive', () => {
  const totals = dailyTotals([day(0, 'b1', 5), day(0, 'b2', 3), day(2, 'b1', 7), day(9, 'b1', 99)], 3, TODAY);
  assert.deepEqual(totals.map((total) => total.ms), [7, 0, 8]);
  assert.equal(totals[2].date, '2026-12-07');
});

test('readingStreak counts from today or from yesterday', 'positive', () => {
  assert.equal(readingStreak([day(0, 'b1', MINUTE), day(1, 'b1', MINUTE), day(2, 'b2', MINUTE)], TODAY), 3);
  assert.equal(readingStreak([day(1, 'b1', MINUTE), day(2, 'b1', MINUTE)], TODAY), 2);
});

test('readingStreak breaks on a gap or a day under one minute', 'negative', () => {
  assert.equal(readingStreak([], TODAY), 0);
  assert.equal(readingStreak([day(2, 'b1', MINUTE)], TODAY), 0);
  assert.equal(readingStreak([day(0, 'b1', MINUTE), day(1, 'b1', MINUTE - 1), day(2, 'b1', MINUTE)], TODAY), 1);
  assert.equal(readingStreak([day(0, 'b1', MINUTE / 2), day(0, 'b2', MINUTE / 2)], TODAY), 1, 'books on one day add up');
});

test('bookTotals adds up per book, most read first', 'positive', () => {
  const totals = bookTotals([day(0, 'b1', 5, 1), day(1, 'b2', 20, 4), day(2, 'b1', 6, 2)]);
  assert.deepEqual(totals, [{ bookId: 'b2', ms: 20, pages: 4 }, { bookId: 'b1', ms: 11, pages: 3 }]);
});

test('summarize totals today, the last 7 days and all time', 'positive', () => {
  const summary = summarize([day(0, 'b1', MINUTE, 3), day(6, 'b1', 2 * MINUTE), day(7, 'b1', 4 * MINUTE, 1)], TODAY);
  assert.equal(summary.todayMs, MINUTE);
  assert.equal(summary.weekMs, 3 * MINUTE);
  assert.equal(summary.totalMs, 7 * MINUTE);
  assert.equal(summary.totalPages, 4);
  assert.equal(summary.streak, 1);
});

test('summarize with no records is all zeros', 'negative', () => {
  assert.deepEqual(summarize([], TODAY), {
    todayMs: 0, weekMs: 0, totalMs: 0, totalPages: 0, streak: 0,
  });
});

test('goalProgress gives the ring fraction and whether the goal is met', 'positive', () => {
  assert.deepEqual(goalProgress(15, 30), { fraction: 0.5, isMet: false });
  assert.deepEqual(goalProgress(30, 30), { fraction: 1, isMet: true });
  assert.deepEqual(goalProgress(45, 30), { fraction: 1, isMet: true }, 'the ring never overfills');
});

test('goalProgress with no goal or negative time', 'negative', () => {
  assert.deepEqual(goalProgress(50, 0), { fraction: 0, isMet: false });
  assert.deepEqual(goalProgress(50, undefined), { fraction: 0, isMet: false });
  assert.deepEqual(goalProgress(-5, 30), { fraction: 0, isMet: false });
});

test('booksFinishedIn counts finished books of that year', 'positive', () => {
  const books = [
    { status: 'finished', finishedAt: new Date(2026, 0, 2).getTime() },
    { status: 'finished', finishedAt: new Date(2026, 11, 31, 23).getTime() },
    { status: 'finished', finishedAt: new Date(2025, 11, 31, 23).getTime() },
  ];
  assert.equal(booksFinishedIn(books, 2026), 2);
  assert.equal(booksFinishedIn(books, 2025), 1);
});

test('booksFinishedIn skips books without a finish date or not finished', 'negative', () => {
  const books = [
    { status: 'finished' }, // finished before dates were recorded
    { status: 'reading', finishedAt: new Date(2026, 3, 1).getTime() },
  ];
  assert.equal(booksFinishedIn(books, 2026), 0);
  assert.equal(booksFinishedIn([], 2026), 0);
});
