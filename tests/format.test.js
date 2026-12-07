import { suite, test, assert } from './harness.js';
import {
  formatNumber, formatPercent, formatPercentValue, formatBytes, formatDecimal, formatDate, daysSince, dayKey, formatDuration, formatTimeLeft,
} from '../js/format.js';

suite('format');

test('formatNumber uses dots for thousands', 'positive', () => {
  assert.equal(formatNumber(1250), '1.250');
  assert.equal(formatNumber(4000000), '4.000.000');
});

test('formatDecimal uses a comma for decimals', 'positive', () => {
  assert.equal(formatDecimal(4.8), '4,8');
  assert.equal(formatDecimal(1234.567, 1), '1.234,6');
});

test('formatPercent formats fractions', 'positive', () => {
  assert.equal(formatPercent(0.995, 1).replace(/\s/g, ''), '99,5%');
});

test('formatBytes picks a unit', 'positive', () => {
  assert.equal(formatBytes(1536), '1,5 KB');
  assert.equal(formatBytes(8 * 1024 * 1024), '8 MB');
});

test('formatNumber/formatBytes handle empty values', 'negative', () => {
  assert.equal(formatNumber(null), '0');
  assert.equal(formatNumber(undefined), '0');
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(null), '0 B');
});

test('formatDate shows a dash when there is no date', 'negative', () => {
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate(0), '—');
});

test('daysSince returns Infinity for a missing timestamp', 'negative', () => {
  assert.equal(daysSince(null), Infinity);
  assert.equal(daysSince(Date.now() - 3 * 86_400_000), 3);
});

test('dayKey uses the local calendar date', 'positive', () => {
  assert.equal(dayKey(new Date(2026, 11, 7, 0, 30).getTime()), '2026-12-07');
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
});

test('formatDuration shows minutes and hours', 'positive', () => {
  assert.equal(formatDuration(45 * 60_000), '45 min');
  assert.equal(formatDuration(125 * 60_000), '2 h 5 min');
  assert.equal(formatDuration(180 * 60_000), '3 h');
  assert.equal(formatDuration(1500 * 60 * 60_000), '1.500 h');
});

test('formatDuration handles less than a minute and missing values', 'negative', () => {
  assert.equal(formatDuration(59_999), '< 1 min');
  assert.equal(formatDuration(null), '< 1 min');
  assert.equal(formatDuration(-5000), '< 1 min');
});

test('formatTimeLeft estimates from the pace so far', 'positive', () => {
  assert.equal(formatTimeLeft(10, 150, 2000), 'about 28 s left');
  assert.equal(formatTimeLeft(5, 1000, 6000), 'about 20 min left');
  assert.equal(formatTimeLeft(100, 150, 100_000), 'about 50 s left');
  assert.equal(formatTimeLeft(100, 200, 100_000), 'about 2 min left');
});

test('formatTimeLeft says nothing too early or when done', 'negative', () => {
  assert.equal(formatTimeLeft(2, 150, 5000), '', 'too few items');
  assert.equal(formatTimeLeft(20, 150, 800), '', 'too little time');
  assert.equal(formatTimeLeft(150, 150, 9000), '', 'finished');
  assert.equal(formatTimeLeft(undefined, 150, 9000), '');
});

test('percent values show a decimal only when needed', 'positive', () => {
  assert.equal(formatPercentValue(100), '100%');
  assert.equal(formatPercentValue(100.5), '100,5%');
  assert.equal(formatPercentValue(99.5), '99,5%');
});

test('percent values never show floating-point noise or extra digits', 'negative', () => {
  assert.equal(formatPercentValue(60), '60%');
  assert.equal(formatPercentValue(240), '240%');
  assert.equal(formatPercentValue(100.5000001), '100,5%');
});
