// Page turn animation (page mode only). epub.js shows the next page instantly; right after
// the jump we play a short slide or fade on the reader stage, so the turn feels like a turn.

// [id, label] for the settings control.
export const PAGE_ANIMATIONS = [['none', 'None'], ['slide', 'Slide'], ['fade', 'Fade']];
const DURATION_MS = 220;
const SLIDE_DISTANCE_PX = 40;

/** Keyframes for one turn. direction: 1 = forward (new page comes from the right), -1 = back. */
export function pageTurnKeyframes(style, direction) {
  if (style === 'fade') return [{ opacity: 0.2 }, { opacity: 1 }];
  if (style === 'slide') {
    return [
      { transform: `translateX(${direction * SLIDE_DISTANCE_PX}px)`, opacity: 0.4 },
      { transform: 'none', opacity: 1 },
    ];
  }
  return [];
}

// People who turned on "reduce motion" in their system get no animation.
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function playPageTurn(element, style, direction) {
  const keyframes = pageTurnKeyframes(style, direction);
  if (!keyframes.length || prefersReducedMotion() || !element.animate) return;
  element.animate(keyframes, { duration: DURATION_MS, easing: 'ease-out' });
}
