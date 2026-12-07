// Reading statistics window: stat cards, minutes per day (last 14 days), most read books.

import { h, openModal, setChildren } from './ui.js';
import { icon } from './icons.js';
import { state } from './state.js';
import { toneStyle } from './colors.js';
import { formatNumber, formatDuration } from './format.js';
import {
  listReadingDays, dailyTotals, bookTotals, summarize,
} from './reading-stats.js';

const CHART_DAYS = 14;
const TOP_BOOKS = 8;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CHART = {
  width: 560, height: 180, top: 12, bottom: 26, left: 8, right: 8, barGap: 6, radius: 4,
};

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
const parseDay = (date) => new Date(`${date}T12:00:00`);

// SVG elements need their own namespace, so the shared h() helper can't build them.
function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  node.append(...children);
  return node;
}

const statCard = (tone, iconName, label, value, detail) => h('div', { class: 'stat-card toned', style: toneStyle(tone) },
  h('span', { class: 'stat-icon' }, icon(iconName, 20)),
  h('span', { class: 'stat-label' }, label),
  h('strong', { class: 'stat-value num' }, value),
  detail ? h('span', { class: 'stat-detail' }, detail) : null);

// Bar path with rounded top corners only (the bottom sits on the baseline).
function barPath(x, y, width, height) {
  const r = Math.min(CHART.radius, width / 2, height);
  const bottom = y + height;
  return `M${x},${bottom}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${bottom}Z`;
}

function dailyChart(days) {
  const maxMs = Math.max(...days.map((day) => day.ms), 60_000);
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const slot = (CHART.width - CHART.left - CHART.right) / days.length;
  const barWidth = slot - CHART.barGap;
  const baseline = CHART.top + plotHeight;
  const tooltip = h('div', { class: 'chart-tooltip', hidden: true });
  const chart = svg('svg', {
    viewBox: `0 0 ${CHART.width} ${CHART.height}`, class: 'chart', role: 'img', 'aria-label': `Reading time per day, last ${CHART_DAYS} days`,
  });

  // Recessive grid: half and full of the highest day.
  [0.5, 1].forEach((fraction) => {
    const y = baseline - plotHeight * fraction;
    chart.append(svg('line', {
      x1: CHART.left, x2: CHART.width - CHART.right, y1: y, y2: y, class: 'chart-grid',
    }));
  });
  chart.append(svg('line', {
    x1: CHART.left, x2: CHART.width - CHART.right, y1: baseline, y2: baseline, class: 'chart-axis',
  }));

  const wrap = h('div', { class: 'chart-wrap' });
  days.forEach((day, index) => {
    const x = CHART.left + index * slot + CHART.barGap / 2;
    const height = day.ms ? Math.max(2, (day.ms / maxMs) * plotHeight) : 0;
    const isToday = index === days.length - 1;
    const label = `${dayMonth.format(parseDay(day.date))}: ${day.ms ? formatDuration(day.ms) : 'no reading'}`;
    const group = svg('g', { class: `chart-day ${isToday ? 'is-today' : ''}`, tabindex: '0', 'aria-label': label });
    if (height) group.append(svg('path', { d: barPath(x, baseline - height, barWidth, height), class: 'chart-bar' }));
    group.append(
      // Hit target: the whole column, so thin bars are easy to hover and tap.
      svg('rect', {
        x: x - CHART.barGap / 2, y: CHART.top, width: slot, height: plotHeight, class: 'chart-hit',
      }),
      svg('text', {
        x: x + barWidth / 2, y: CHART.height - 8, class: 'chart-label', 'text-anchor': 'middle',
      }, weekday.format(parseDay(day.date)).slice(0, 2)),
    );
    const show = () => {
      tooltip.textContent = label;
      tooltip.hidden = false;
      const left = ((x + barWidth / 2) / CHART.width) * 100;
      tooltip.style.left = `clamp(70px, ${left}%, calc(100% - 70px))`;
    };
    const hide = () => { tooltip.hidden = true; };
    group.addEventListener('pointerenter', show);
    group.addEventListener('pointerleave', hide);
    group.addEventListener('focus', show);
    group.addEventListener('blur', hide);
    chart.append(group);
  });
  wrap.append(chart, tooltip);
  return h('div', {},
    h('div', { class: 'chart-head' },
      h('h3', {}, `Last ${formatNumber(CHART_DAYS)} days`),
      h('span', { class: 'muted num' }, `Highest: ${formatDuration(maxMs)}`)),
    wrap);
}

function topBooks(records) {
  const totals = bookTotals(records).slice(0, TOP_BOOKS);
  if (!totals.length) return null;
  const maxMs = totals[0].ms || 1;
  return h('div', {},
    h('h3', { class: 'stats-heading' }, 'Most read'),
    h('div', { class: 'top-books' }, totals.map((total) => {
      const book = state.books.get(total.bookId);
      return h('div', { class: 'top-book' },
        h('span', { class: 'top-book-title' }, book?.title || 'Removed book'),
        h('span', { class: 'top-book-bar' }, h('span', { style: `width:${Math.max(2, (total.ms / maxMs) * 100)}%` })),
        h('span', { class: 'top-book-time num' }, formatDuration(total.ms)),
        h('span', { class: 'top-book-pages num' }, total.pages ? `${formatNumber(total.pages)} pages` : ''));
    })));
}

export async function openReadingStats() {
  const body = h('div', { class: 'stats' }, h('p', { class: 'hint' }, 'Loading…'));
  openModal({
    title: 'Reading statistics', className: 'modal-wide', body, actions: [{ label: 'Close' }],
  });

  const records = await listReadingDays();
  if (!records.length) {
    setChildren(body, h('div', { class: 'stats-empty' },
      h('span', { class: 'stats-empty-icon toned', style: toneStyle('blue') }, icon('chart', 28)),
      h('p', {}, 'No reading recorded yet. Open a book and read for a minute; your time and pages show up here.')));
    return;
  }

  const summary = summarize(records);
  setChildren(body,
    h('div', { class: 'stat-cards' },
      statCard('blue', 'clock', 'Today', formatDuration(summary.todayMs)),
      statCard('violet', 'chart', 'Last 7 days', formatDuration(summary.weekMs)),
      statCard('orange', 'flame', 'Streak', `${formatNumber(summary.streak)} ${summary.streak === 1 ? 'day' : 'days'}`,
        summary.streak ? 'Keep it going!' : 'Read today to start one'),
      statCard('green', 'bookOpen', 'All time', formatDuration(summary.totalMs), `${formatNumber(summary.totalPages)} pages turned`)),
    dailyChart(dailyTotals(records, CHART_DAYS)),
    topBooks(records),
    h('p', { class: 'hint' }, 'Statistics stay on this device and are included in backups. Pages are counted in page mode only.'));
}
