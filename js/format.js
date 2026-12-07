// Shared number/date formatting. Numbers always use the Indonesian locale (1.250 / 4,8).

const LOCALE = 'id-ID';
const integerFormat = new Intl.NumberFormat(LOCALE);
const percentFormats = new Map();

export const formatNumber = (value) => integerFormat.format(value ?? 0);

export function formatPercent(fraction, digits = 0) {
  if (!percentFormats.has(digits)) {
    percentFormats.set(digits, new Intl.NumberFormat(LOCALE, {
      style: 'percent',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }));
  }
  return percentFormats.get(digits).format(fraction ?? 0);
}

// A percent value such as a font size: "100%" when whole, "100,5%" in between.
export const formatPercentValue = (percent) => formatPercent(percent / 100, Number.isInteger(percent) ? 0 : 1);


export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${formatDecimal(bytes / 1024 ** exponent, 1)} ${units[exponent]}`;
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export const formatDate = (timestamp) => (timestamp ? dateFormat.format(new Date(timestamp)) : '—');
export const formatDateTime = (timestamp) => (timestamp ? dateTimeFormat.format(new Date(timestamp)) : '—');

/** Local calendar date, "YYYY-MM-DD" (not UTC: in Jakarta, 6 a.m. is still "today"). */
export function dayKey(timestamp) {
  const date = new Date(timestamp);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysSince(timestamp) {
  if (!timestamp) return Infinity;
  return Math.floor((Date.now() - timestamp) / 86_400_000);
}

const decimalFormats = new Map();

export function formatDecimal(value, maxDigits = 2) {
  if (!decimalFormats.has(maxDigits)) {
    decimalFormats.set(maxDigits, new Intl.NumberFormat(LOCALE, { maximumFractionDigits: maxDigits }));
  }
  return decimalFormats.get(maxDigits).format(value ?? 0);
}

// The estimate jumps around at the start, so it appears only after a few items and seconds.
const TIME_LEFT_MIN_DONE = 3;
const TIME_LEFT_MIN_ELAPSED_MS = 1500;

/** Progress estimate: "about 20 s left", "about 3 min left", or '' while it's too early to tell. */
export function formatTimeLeft(done, total, elapsedMs) {
  if (!(done >= TIME_LEFT_MIN_DONE) || !(elapsedMs >= TIME_LEFT_MIN_ELAPSED_MS) || done >= total) return '';
  const leftMs = (elapsedMs / done) * (total - done);
  if (leftMs < 60_000) return `about ${formatNumber(Math.max(1, Math.round(leftMs / 1000)))} s left`;
  return `about ${formatNumber(Math.round(leftMs / 60_000))} min left`;
}

/** Reading time: "45 min", "2 h 5 min", "< 1 min". */
export function formatDuration(ms) {
  const minutes = Math.floor((ms || 0) / 60_000);
  if (minutes < 1) return '< 1 min';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${formatNumber(minutes)} min`;
  return rest ? `${formatNumber(hours)} h ${rest} min` : `${formatNumber(hours)} h`;
}
