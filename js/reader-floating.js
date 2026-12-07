// Building blocks for the reader's floating toolbar, shared by Read aloud and Auto page turn.

import { h, openMenu } from './ui.js';
import { icon } from './icons.js';

const ICON_SIZE = 22;

export const floatingIconButton = (iconName, label, onClick) => h('button', {
  class: 'icon-btn', type: 'button', 'aria-label': label, title: label, onclick: onClick,
}, icon(iconName, ICON_SIZE));

/** Text button that opens a menu; `getItems()` is called on every click so checkmarks stay current. */
export function floatingMenuButton(label, getItems, extraClass = '') {
  const button = h('button', {
    class: `floating-text-btn ${extraClass}`, type: 'button', 'aria-label': label, title: label,
  });
  button.addEventListener('click', () => openMenu(button, getItems()));
  return button;
}

/** Shows ▶ when paused and ⏸ while running. */
export function setPlayState(button, isPaused, { pauseLabel = 'Pause', continueLabel = 'Continue' } = {}) {
  const label = isPaused ? continueLabel : pauseLabel;
  button.replaceChildren(icon(isPaused ? 'play' : 'pause', ICON_SIZE));
  button.setAttribute('aria-label', label);
  button.title = label;
}

export const floatingBar = (label, iconName, ...buttons) => h('div', { class: 'floating-bar', role: 'toolbar', 'aria-label': label },
  h('span', { class: 'floating-label' }, icon(iconName, 18), h('span', {}, label)),
  ...buttons);
