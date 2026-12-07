// Shared UI building blocks: element helper, modal, confirm, prompt, choice,
// searchable picker, popover menu, toast, and progress dialog.

import { icon } from './icons.js';
import { formatNumber, formatTimeLeft } from './format.js';

const PROPERTY_KEYS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'htmlFor', 'indeterminate']);

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props || {}).forEach(([key, value]) => {
    if (value == null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (PROPERTY_KEYS.has(key)) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  });
  children.flat(Infinity).forEach((child) => {
    if (child == null || child === false) return;
    node.append(child instanceof Node ? child : String(child));
  });
  return node;
}

// Mouse/trackpad: safe to focus inputs automatically (on phones that would pop up the keyboard).
export const isFinePointer = () => window.matchMedia('(pointer: fine)').matches;

// ---------- Modal ----------
// Never closes on outside click or Escape — only through ×, Close, or Cancel.
export function openModal({
  title, body, actions = [], className = '', dismissible = true, onClose,
}) {
  const overlay = h('div', { class: 'modal-overlay' });
  const blockOutside = (event) => event.stopPropagation();
  overlay.addEventListener('mousedown', blockOutside);
  overlay.addEventListener('click', blockOutside);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    onClose?.();
  };

  const footer = actions.length ? h('div', { class: 'modal-footer' }) : null;
  const buttons = actions.map((action) => {
    const button = h('button', {
      class: `btn ${action.variant || ''}`,
      type: 'button',
      disabled: action.disabled,
      onclick: () => (action.onClick ? action.onClick(close, button) : close()),
    }, action.icon ? icon(action.icon, 18) : null, action.label);
    if (action.align === 'start') button.classList.add('align-start');
    footer.append(button);
    return button;
  });

  const dialog = h('div', { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'modal-header' },
      h('h2', { class: 'modal-title' }, title),
      dismissible ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close }, icon('x')) : null),
    h('div', { class: 'modal-body' }, body),
    footer);

  overlay.append(dialog);
  document.getElementById('modal-root').append(overlay);
  return { close, overlay, dialog, buttons };
}

// Opens a modal that resolves a promise exactly once. `build(done)` returns
// { body, actions }; calling done(value) closes it. ×/Close resolves `cancelValue`.
export function dialog({
  title, className = 'modal-small', cancelValue = null, build,
}) {
  return new Promise((resolve) => {
    let settled = false;
    let modal = null;
    const done = (value) => {
      if (settled) return;
      settled = true;
      modal?.close();
      resolve(value);
    };
    const { body, actions = [], onOpen } = build(done);
    modal = openModal({
      title,
      className,
      body,
      actions,
      onClose: () => {
        if (settled) return;
        settled = true;
        resolve(cancelValue);
      },
    });
    onOpen?.();
  });
}

export function confirmDialog({
  title = 'Are you sure?', message, confirmLabel = 'Delete', cancelLabel = 'Cancel', danger = true,
}) {
  return dialog({
    title,
    cancelValue: false,
    build: (done) => ({
      body: h('p', { class: 'dialog-message' }, message),
      actions: [
        { label: cancelLabel, onClick: () => done(false) },
        { label: confirmLabel, variant: danger ? 'danger' : 'primary', onClick: () => done(true) },
      ],
    }),
  });
}

// Resolves with the chosen value, or null when dismissed.
export function choiceDialog({ title, message, choices, cancelLabel = 'Cancel' }) {
  return dialog({
    title,
    build: (done) => ({
      body: h('div', {},
        message ? h('div', { class: 'dialog-message' }, message) : null,
        h('div', { class: 'choice-list' }, choices.map((choice) => h('button', {
          class: `choice ${choice.variant || ''}`,
          type: 'button',
          onclick: () => done(choice.value),
        },
        choice.icon ? icon(choice.icon) : null,
        h('span', { class: 'choice-text' },
          h('span', { class: 'choice-label' }, choice.label),
          choice.description ? h('span', { class: 'choice-description' }, choice.description) : null))))),
      actions: [{ label: cancelLabel, onClick: () => done(null) }],
    }),
  });
}

export function promptDialog({
  title, label, value = '', placeholder = '', confirmLabel = 'Save', multiline = false,
}) {
  return dialog({
    title,
    build: (done) => {
      const input = multiline
        ? h('textarea', { class: 'input textarea', rows: 5, placeholder }, value)
        : h('input', { class: 'input', type: 'text', value, placeholder });
      const submit = () => {
        const text = input.value.trim();
        if (!text && !multiline) {
          input.focus();
          return;
        }
        done(text);
      };
      if (!multiline) input.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit(); });
      return {
        body: h('label', { class: 'field' }, label ? h('span', { class: 'field-label' }, label) : null, input),
        actions: [
          { label: 'Cancel', onClick: () => done(null) },
          { label: confirmLabel, variant: 'primary', onClick: submit },
        ],
        onOpen: () => setTimeout(() => input.focus(), 30),
      };
    },
  });
}

// Searchable list picker for large lists (authors, tags, series, categories).
export function pickFromList({
  title, items, placeholder = 'Search…', emptyText = 'No matches',
}) {
  const MAX_VISIBLE = 300;
  return dialog({
    title,
    className: 'modal-picker',
    build: (done) => {
      const input = h('input', { type: 'search', class: 'input', placeholder });
      const list = h('div', { class: 'picker-list' });
      const render = () => {
        const query = input.value.trim().toLowerCase();
        const matches = query ? items.filter((item) => item.label.toLowerCase().includes(query)) : items;
        setChildren(list,
          matches.slice(0, MAX_VISIBLE).map((item) => h('button', {
            class: `picker-item ${item.className || ''}`,
            type: 'button',
            onclick: () => done(item.value),
          },
          item.icon ? icon(item.icon, 18) : null,
          h('span', { class: 'picker-label' }, item.label),
          item.count != null ? h('span', { class: 'picker-count num' }, formatNumber(item.count)) : null)),
          !matches.length ? h('div', { class: 'picker-hint' }, emptyText) : null,
          matches.length > MAX_VISIBLE ? h('div', { class: 'picker-hint' },
            `Showing ${formatNumber(MAX_VISIBLE)} of ${formatNumber(matches.length)}. Type to narrow down.`) : null);
      };
      input.addEventListener('input', render);
      render();
      return {
        body: h('div', { class: 'picker' }, input, list),
        onOpen: () => { if (isFinePointer()) setTimeout(() => input.focus(), 30); },
      };
    },
  });
}

// ---------- Popover menu ----------
let openMenuNode = null;

export function closeMenu() {
  openMenuNode?.remove();
  openMenuNode = null;
}

export function openMenu(anchor, items) {
  closeMenu();
  const menu = h('div', { class: 'menu', role: 'menu' });
  items.filter(Boolean).forEach((item) => {
    if (item.separator) {
      menu.append(h('div', { class: 'menu-separator' }));
      return;
    }
    menu.append(h('button', {
      class: `menu-item ${item.danger ? 'danger' : ''}`,
      type: 'button',
      role: 'menuitem',
      onclick: (event) => {
        event.stopPropagation();
        closeMenu();
        item.onClick();
      },
    }, item.icon ? icon(item.icon, 18) : null, h('span', {}, item.label)));
  });
  document.body.append(menu);
  const rect = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
  const top = rect.bottom + 6 + height > window.innerHeight ? Math.max(8, rect.top - height - 6) : rect.bottom + 6;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  openMenuNode = menu;
  setTimeout(() => document.addEventListener('click', closeMenu, { once: true }), 0);
}

// ---------- Toast ----------
export function toast(message, { action, duration = 4000 } = {}) {
  const node = h('div', { class: 'toast', role: 'status' },
    h('span', {}, message),
    action ? h('button', {
      class: 'toast-action',
      type: 'button',
      onclick: () => {
        node.remove();
        action.onClick();
      },
    }, action.label) : null);
  document.getElementById('toast-root').append(node);
  if (duration) setTimeout(() => node.remove(), duration);
  return node;
}

// ---------- Progress ----------
export function openProgress({ title, cancellable = true }) {
  const controller = new AbortController();
  const label = h('div', { class: 'progress-label' }, 'Starting…');
  const fill = h('div', { class: 'progress-fill' });
  const detail = h('div', { class: 'progress-detail' });
  // Counting starts after the folder has been searched, so the estimate is timed from the first count.
  let countStart = null;
  const modal = openModal({
    title,
    className: 'modal-small',
    dismissible: false,
    body: h('div', { class: 'progress' }, label, h('div', { class: 'progress-track' }, fill), detail),
    actions: cancellable ? [{
      label: 'Stop',
      onClick: (close, button) => {
        controller.abort();
        button.disabled = true;
        label.textContent = 'Stopping…';
      },
    }] : [],
  });
  return {
    signal: controller.signal,
    update({ done, total, current, text }) {
      if (text) label.textContent = text;
      else if (total) {
        countStart ??= { at: Date.now(), done };
        const timeLeft = formatTimeLeft(done - countStart.done, total - countStart.done, Date.now() - countStart.at);
        label.textContent = `${formatNumber(done)} of ${formatNumber(total)}${timeLeft ? ` · ${timeLeft}` : ''}`;
      }
      fill.style.width = total ? `${Math.round((done / total) * 100)}%` : '0%';
      fill.classList.toggle('indeterminate', !total);
      if (current != null) detail.textContent = current;
    },
    close: modal.close,
  };
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Like replaceChildren, but skips null/false (replaceChildren would render them as text).
export function setChildren(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter((child) => child != null && child !== false));
}

// ---------- Form controls (shared by all settings screens) ----------

/**
 * − value + control for numbers. With `allowDefault`, null means "Default" and a reset button appears.
 * format: value → label (use format.js helpers so numbers follow id-ID).
 */
export function stepper({
  value, min, max, step, format, onChange, allowDefault = false, startAt = min, label,
}) {
  let current = value;
  const display = h('span', { class: 'stepper-value num' });
  const decrease = h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Decrease ${label || ''}`.trim() }, icon('minus', 18));
  const increase = h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Increase ${label || ''}`.trim() }, icon('plus', 18));
  const reset = allowDefault ? h('button', { class: 'link stepper-reset', type: 'button' }, 'Default') : null;
  // toFixed drops floating-point noise (0.1 + 0.1 + 0.1 = 0.30000000000000004).
  const round = (number) => Number((Math.round(number / step) * step).toFixed(4));
  const refresh = () => {
    display.textContent = current == null ? 'Default' : format(current);
    decrease.disabled = current != null && current <= min;
    increase.disabled = current != null && current >= max;
    if (reset) reset.hidden = current == null;
  };
  const set = (next) => {
    current = next;
    refresh();
    onChange(next);
  };
  decrease.addEventListener('click', () => set(current == null ? startAt : Math.max(min, round(current - step))));
  increase.addEventListener('click', () => set(current == null ? startAt : Math.min(max, round(current + step))));
  reset?.addEventListener('click', () => set(null));
  refresh();
  return h('div', { class: 'stepper' }, reset, decrease, display, increase);
}

export function segmented(options, current, onSelect) {
  const root = h('div', { class: 'segmented', role: 'radiogroup' });
  options.forEach(([value, text]) => {
    root.append(h('button', {
      class: `segment ${value === current ? 'active' : ''}`,
      type: 'button',
      role: 'radio',
      'aria-checked': String(value === current),
      onclick: () => {
        root.querySelectorAll('.segment').forEach((node) => node.classList.remove('active'));
        root.children[options.findIndex(([v]) => v === value)].classList.add('active');
        onSelect(value);
      },
    }, text));
  });
  return root;
}

export const switchControl = ({ checked, onChange, label }) => h('input', {
  type: 'checkbox', class: 'switch', checked, 'aria-label': label, onchange: (event) => onChange(event.target.checked),
});

export const colorInput = ({ value, onChange, label }) => h('input', {
  type: 'color', class: 'color-input', value, 'aria-label': label, onchange: (event) => onChange(event.target.value),
});

// Labelled row: label (+ optional description) on the left, control on the right.
export const fieldRow = (label, control, description) => h('div', { class: 'field-row' },
  h('div', { class: 'field-row-text' },
    h('span', { class: 'field-row-label' }, label),
    description ? h('span', { class: 'field-row-description' }, description) : null),
  control);

// Tabs: [{ id, label, render: () => Node }]. Re-renders the active tab on demand.
export function tabs(items, { active = items[0].id, onChange } = {}) {
  let current = active;
  const bar = h('div', { class: 'tabs', role: 'tablist' });
  const panel = h('div', { class: 'tab-panel', role: 'tabpanel' });
  const render = () => {
    setChildren(bar, items.map((item) => h('button', {
      class: `tab ${item.id === current ? 'active' : ''}`,
      type: 'button',
      role: 'tab',
      'aria-selected': String(item.id === current),
      onclick: () => {
        current = item.id;
        render();
        onChange?.(current);
      },
    }, item.label)));
    setChildren(panel, items.find((item) => item.id === current).render());
  };
  render();
  return { root: h('div', { class: 'tabs-root' }, bar, panel), render, get active() { return current; } };
}
