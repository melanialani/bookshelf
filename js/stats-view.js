// Reading statistics window: stat cards, goals, minutes per day (last 14 days), most read books.

import {
  h, openModal, setChildren, dialog, stepper, fieldRow,
} from './ui.js';
import { icon } from './icons.js';
import { state } from './state.js';
import { toneStyle } from './colors.js';
import { formatNumber, formatDuration } from './format.js';
import {
  listReadingDays, dailyTotals, bookTotals, summarize, goalProgress, booksFinishedIn,
} from './reading-stats.js';

const CHART_DAYS = 14;
const TOP_BOOKS = 8;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CHART = {
  width: 560, height: 180, top: 12, bottom: 26, left: 8, right: 8, barGap: 6, radius: 4,
};
const MINUTE_MS = 60_000;
const RING = { size: 64, stroke: 7 };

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

// goalMs: daily goal (0 = none). Days that reach it get a green bar, and a dashed line marks the goal.
function dailyChart(days, goalMs) {
  const maxMs = Math.max(...days.map((day) => day.ms), goalMs, MINUTE_MS);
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
  const goalY = baseline - plotHeight * (goalMs / maxMs);

  const wrap = h('div', { class: 'chart-wrap' });
  days.forEach((day, index) => {
    const x = CHART.left + index * slot + CHART.barGap / 2;
    const height = day.ms ? Math.max(2, (day.ms / maxMs) * plotHeight) : 0;
    const isToday = index === days.length - 1;
    const isMet = goalProgress(day.ms, goalMs).isMet;
    const label = `${dayMonth.format(parseDay(day.date))}: ${day.ms ? formatDuration(day.ms) : 'no reading'}${isMet ? ' · goal reached' : ''}`;
    const classes = ['chart-day', isToday ? 'is-today' : '', isMet ? 'is-met' : ''].join(' ');
    const group = svg('g', { class: classes, tabindex: '0', 'aria-label': label });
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
  // Drawn last so it stays visible above the bars.
  if (goalMs) {
    chart.append(svg('line', {
      x1: CHART.left, x2: CHART.width - CHART.right, y1: goalY, y2: goalY, class: 'chart-goal',
    }));
  }
  wrap.append(chart, tooltip);
  return h('div', {},
    h('div', { class: 'chart-head' },
      h('h3', {}, `Last ${formatNumber(CHART_DAYS)} days`),
      h('span', { class: 'muted num' }, `Highest: ${formatDuration(maxMs)}`)),
    wrap,
    goalMs ? h('div', { class: 'chart-legend' },
      h('span', { class: 'legend-item' }, h('span', { class: 'legend-swatch is-met' }), 'Goal reached'),
      h('span', { class: 'legend-item' }, h('span', { class: 'legend-line' }), `Daily goal (${formatDuration(goalMs)})`)) : null);
}

// ---------- Goals ----------

// A circle that fills up as the goal gets closer.
function progressRing(fraction, tone) {
  const radius = (RING.size - RING.stroke) / 2;
  const center = RING.size / 2;
  const circumference = 2 * Math.PI * radius;
  return svg('svg', {
    viewBox: `0 0 ${RING.size} ${RING.size}`, class: 'goal-ring', style: toneStyle(tone), 'aria-hidden': 'true',
  },
  svg('circle', {
    cx: center, cy: center, r: radius, class: 'goal-ring-track',
  }),
  fraction > 0 ? svg('circle', {
    cx: center,
    cy: center,
    r: radius,
    class: 'goal-ring-fill',
    'stroke-dasharray': `${circumference * fraction} ${circumference}`,
    transform: `rotate(-90 ${center} ${center})`,
  }) : '');
}

function goalCard({
  tone, label, value, goal, progressText, reachedText,
}) {
  const { fraction, isMet } = goalProgress(value, goal);
  let detail = 'No goal set';
  if (goal) detail = isMet ? reachedText : `${formatNumber(Math.round(fraction * 100))}% of your goal`;
  return h('div', { class: `goal-card toned ${isMet ? 'is-met' : ''}`, style: toneStyle(tone) },
    progressRing(fraction, tone),
    h('div', { class: 'goal-text' },
      h('span', { class: 'stat-label' }, label),
      h('strong', { class: 'goal-value num' }, goal ? progressText : '—'),
      h('span', { class: 'stat-detail' }, isMet ? icon('circleCheck', 14) : null, detail)));
}

function goalsSection(todayMs, onGoalsChanged) {
  const { dailyGoalMinutes, yearlyBookGoal } = state.settings;
  const year = new Date().getFullYear();
  const finished = booksFinishedIn([...state.books.values()], year);
  return h('div', {},
    h('div', { class: 'chart-head' },
      h('h3', {}, 'Goals'),
      h('button', { class: 'link', type: 'button', onclick: () => editGoals(onGoalsChanged) }, 'Set goals')),
    h('div', { class: 'goal-cards' },
      goalCard({
        tone: 'teal',
        label: 'Reading today',
        value: todayMs / MINUTE_MS,
        goal: dailyGoalMinutes,
        progressText: `${formatNumber(Math.floor(todayMs / MINUTE_MS))} / ${formatNumber(dailyGoalMinutes)} min`,
        reachedText: 'Goal reached today!',
      }),
      goalCard({
        tone: 'pink',
        label: `Books finished in ${year}`,
        value: finished,
        goal: yearlyBookGoal,
        progressText: `${formatNumber(finished)} / ${formatNumber(yearlyBookGoal)}`,
        reachedText: `Goal reached for ${year}!`,
      })));
}

const offOr = (unit) => (value) => (value ? `${formatNumber(value)} ${unit}` : 'Off');

async function editGoals(onGoalsChanged) {
  const draft = {
    dailyGoalMinutes: state.settings.dailyGoalMinutes,
    yearlyBookGoal: state.settings.yearlyBookGoal,
  };
  const saved = await dialog({
    title: 'Reading goals',
    build: (done) => ({
      body: h('div', { class: 'settings-list' },
        fieldRow('Minutes per day', stepper({
          value: draft.dailyGoalMinutes, min: 0, max: 600, step: 5, label: 'minutes per day', format: offOr('min'),
          onChange: (value) => { draft.dailyGoalMinutes = value; },
        })),
        fieldRow('Books this year', stepper({
          value: draft.yearlyBookGoal, min: 0, max: 500, step: 1, label: 'books this year', format: offOr('books'),
          onChange: (value) => { draft.yearlyBookGoal = value; },
        }), 'Books count when you finish them or mark them finished.')),
      actions: [
        { label: 'Cancel', onClick: () => done(false) },
        { label: 'Save', variant: 'primary', onClick: () => done(true) },
      ],
    }),
  });
  if (!saved) return;
  await state.setSettings(draft);
  onGoalsChanged();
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

// Fills the window; runs again after the goals change.
async function renderStats(body) {
  const records = await listReadingDays();
  const rerender = () => renderStats(body);
  if (!records.length) {
    setChildren(body, h('div', { class: 'stats-empty' },
      h('span', { class: 'stats-empty-icon toned', style: toneStyle('blue') }, icon('chart', 28)),
      h('p', {}, 'No reading recorded yet. Open a book and read for a minute; your time and pages show up here.')),
    goalsSection(0, rerender));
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
    goalsSection(summary.todayMs, rerender),
    dailyChart(dailyTotals(records, CHART_DAYS), state.settings.dailyGoalMinutes * MINUTE_MS),
    topBooks(records),
    h('p', { class: 'hint' }, 'Statistics stay on this device and are included in backups. Pages are counted in page mode only.'));
}

export function openReadingStats() {
  const body = h('div', { class: 'stats' }, h('p', { class: 'hint' }, 'Loading…'));
  openModal({
    title: 'Reading statistics', className: 'modal-wide', body, actions: [{ label: 'Close' }],
  });
  renderStats(body);
}
