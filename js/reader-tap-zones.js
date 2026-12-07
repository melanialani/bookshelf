// Tap zones: the page is split into a 3×3 grid and each zone runs an action you choose
// (next page, previous page, menu, …). Pure helpers, no DOM; reader.js runs the actions.

// [id, label] in the order the settings list shows them.
export const TAP_ACTIONS = [
  ['prev', 'Previous'],
  ['next', 'Next'],
  ['menu', 'Menu'],
  ['bookmark', 'Bookmark'],
  ['readAloud', 'Read aloud'],
  ['autoTurn', 'Auto turn'],
  ['none', 'Nothing'],
];
export const ZONE_COUNT = 9;
const ACTION_IDS = new Set(TAP_ACTIONS.map(([id]) => id));

/** The grid that matches the older "tapping the left side" setting, so nothing changes until you edit it. */
export function defaultTapZones(tapMode = 'sides') {
  const left = tapMode === 'next' ? 'next' : 'prev';
  return [left, 'menu', 'next', left, 'menu', 'next', left, 'menu', 'next'];
}

/** The saved grid, or the default when nothing valid is saved (older saves have no grid). */
export function tapZonesOf(readerSettings) {
  const zones = readerSettings.tapZones;
  const isValid = Array.isArray(zones) && zones.length === ZONE_COUNT && zones.every((id) => ACTION_IDS.has(id));
  return isValid ? zones : defaultTapZones(readerSettings.tapMode);
}

/** Zone 0–8 (rows top to bottom, each left to right) for a tap at fractions x and y of the page. */
export function zoneAt(x, y) {
  const cell = (fraction) => Math.min(2, Math.max(0, Math.floor(fraction * 3)));
  return cell(y) * 3 + cell(x);
}
