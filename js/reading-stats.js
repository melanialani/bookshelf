// Reading statistics: time and pages per day and book (store "readingDays").
// A record: { id: "<date>|<bookId>", date: "YYYY-MM-DD" (local), bookId, ms, pages }
//
// The tracker counts the time between reader activity (page turns, taps, keys). A gap longer
// than IDLE_LIMIT_MS counts as IDLE_LIMIT_MS, so a book left open overnight adds 5 minutes, not 8 hours.

import * as db from './db.js';
import { state } from './state.js';
import { dayKey } from './format.js';

export const IDLE_LIMIT_MS = 5 * 60_000;
const FLUSH_INTERVAL_MS = 60_000;
const MIN_DAY_MS = 60_000; // a day counts toward the streak after one minute of reading

// ---------- Pure helpers (unit-tested) ----------

/** The date `days` calendar days before `timestamp` (safe across daylight-saving changes). */
export function daysBefore(timestamp, days) {
  const date = new Date(timestamp);
  return dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - days, 12));
}

export const recordId = (date, bookId) => `${date}|${bookId}`;

// date -> total ms over all books
function totalsByDate(records) {
  const totals = new Map();
  records.forEach((record) => totals.set(record.date, (totals.get(record.date) || 0) + record.ms));
  return totals;
}

/** Milliseconds a gap between two activities adds (never negative, never more than the idle limit). */
export const countedGap = (gapMs) => Math.min(Math.max(gapMs, 0), IDLE_LIMIT_MS);

/** Adds time and pages to a day record (creates it when `record` is null). */
export function addReading(record, {
  date, bookId, ms = 0, pages = 0,
}) {
  return {
    id: recordId(date, bookId),
    date,
    bookId,
    ms: (record?.ms || 0) + ms,
    pages: (record?.pages || 0) + pages,
  };
}

/** Total per day for the last `days` days up to `today`, oldest first, including days without reading. */
export function dailyTotals(records, days, today = Date.now()) {
  const totals = totalsByDate(records);
  const result = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = daysBefore(today, offset);
    result.push({ date, ms: totals.get(date) || 0 });
  }
  return result;
}

/** Days in a row with reading, ending today (or yesterday, so the streak survives until you read today). */
export function readingStreak(records, today = Date.now()) {
  const readDays = new Set();
  totalsByDate(records).forEach((ms, date) => { if (ms >= MIN_DAY_MS) readDays.add(date); });
  let offset = readDays.has(dayKey(today)) ? 0 : 1;
  let streak = 0;
  while (readDays.has(daysBefore(today, offset))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

/** Time and pages per book, most read first. */
export function bookTotals(records) {
  const totals = new Map();
  records.forEach(({ bookId, ms, pages }) => {
    const total = totals.get(bookId) || { bookId, ms: 0, pages: 0 };
    total.ms += ms;
    total.pages += pages;
    totals.set(bookId, total);
  });
  return [...totals.values()].sort((a, b) => b.ms - a.ms);
}

/** Totals for the stat cards. */
export function summarize(records, today = Date.now()) {
  const todayKey = dayKey(today);
  const weekStart = daysBefore(today, 6); // last 7 days including today
  const sum = (list, key) => list.reduce((total, record) => total + record[key], 0);
  return {
    todayMs: sum(records.filter((record) => record.date === todayKey), 'ms'),
    weekMs: sum(records.filter((record) => record.date >= weekStart && record.date <= todayKey), 'ms'),
    totalMs: sum(records, 'ms'),
    totalPages: sum(records, 'pages'),
    streak: readingStreak(records, today),
  };
}

/** Progress toward a goal: fraction 0–1 for the ring, and whether it is reached. A goal of 0 means none. */
export function goalProgress(value, goal) {
  if (!(goal > 0)) return { fraction: 0, isMet: false };
  return { fraction: Math.min(Math.max(value, 0) / goal, 1), isMet: value >= goal };
}

/** Books finished in a calendar year. Books finished before finish dates were recorded have none and don't count. */
export function booksFinishedIn(books, year) {
  return books.filter((book) => book.status === 'finished' && book.finishedAt
    && new Date(book.finishedAt).getFullYear() === year).length;
}

// ---------- Storage ----------

export const listReadingDays = () => db.getAll('readingDays');

// ---------- Tracker (used by the reader) ----------

let tracking = null; // { bookId, lastActivityAt, pendingMs, pendingPages, timer }

async function flush() {
  if (!tracking || (!tracking.pendingMs && !tracking.pendingPages)) return;
  const { bookId, pendingMs: ms, pendingPages: pages } = tracking;
  tracking.pendingMs = 0;
  tracking.pendingPages = 0;
  const date = dayKey(Date.now());
  const existing = await db.get('readingDays', recordId(date, bookId));
  await db.put('readingDays', addReading(existing, {
    date, bookId, ms, pages,
  }));
  state.touch('readingDays');
}

// Adds the time since the last activity.
function addElapsed() {
  const now = Date.now();
  tracking.pendingMs += countedGap(now - tracking.lastActivityAt);
  tracking.lastActivityAt = now;
}

/** Call on every reader activity. `isPageTurn` counts a page (page mode only). */
export function noteReadingActivity({ isPageTurn = false } = {}) {
  if (!tracking || document.hidden) return;
  addElapsed();
  if (isPageTurn) tracking.pendingPages += 1;
}

function handleVisibilityChange() {
  if (!tracking) return;
  if (document.hidden) {
    addElapsed(); // the time up to now still counts
    flush();
  } else {
    tracking.lastActivityAt = Date.now(); // time with the app in the background doesn't count
  }
}

export function startReadingTracker(bookId) {
  stopReadingTracker();
  tracking = {
    bookId, lastActivityAt: Date.now(), pendingMs: 0, pendingPages: 0,
  };
  tracking.timer = setInterval(() => {
    noteReadingActivity();
    flush();
  }, FLUSH_INTERVAL_MS);
  document.addEventListener('visibilitychange', handleVisibilityChange);
}

export async function stopReadingTracker() {
  if (!tracking) return;
  noteReadingActivity();
  const ending = tracking;
  clearInterval(ending.timer);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  await flush();
  tracking = null;
}
