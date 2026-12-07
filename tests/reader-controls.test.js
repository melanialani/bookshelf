import { suite, test, assert } from './harness.js';
import {
  TAP_ACTIONS, ZONE_COUNT, defaultTapZones, tapZonesOf, zoneAt,
} from '../js/reader-tap-zones.js';
import { PAGE_ANIMATIONS, pageTurnKeyframes } from '../js/reader-page-turn.js';
import { DEFAULT_READER_SETTINGS } from '../js/reader-style.js';

suite('reader-controls');

test('default tap zones follow the older "tapping the left side" setting', 'positive', () => {
  assert.deepEqual(defaultTapZones('sides'), ['prev', 'menu', 'next', 'prev', 'menu', 'next', 'prev', 'menu', 'next']);
  assert.deepEqual(defaultTapZones('next').filter((id) => id === 'next').length, 6);
  assert.equal(defaultTapZones().length, ZONE_COUNT);
});

test('tapZonesOf uses a valid saved grid', 'positive', () => {
  const zones = ['none', 'menu', 'bookmark', 'prev', 'menu', 'next', 'readAloud', 'autoTurn', 'next'];
  assert.deepEqual(tapZonesOf({ tapMode: 'sides', tapZones: zones }), zones);
});

test('tapZonesOf ignores a missing, short or unknown grid', 'negative', () => {
  const fallback = defaultTapZones('next');
  assert.deepEqual(tapZonesOf({ tapMode: 'next', tapZones: null }), fallback);
  assert.deepEqual(tapZonesOf({ tapMode: 'next' }), fallback, 'older saves have no tapZones');
  assert.deepEqual(tapZonesOf({ tapMode: 'next', tapZones: ['next', 'prev'] }), fallback);
  assert.deepEqual(tapZonesOf({ tapMode: 'next', tapZones: Array(9).fill('jump') }), fallback);
});

test('zoneAt maps a tap to rows and columns', 'positive', () => {
  assert.equal(zoneAt(0.1, 0.1), 0);
  assert.equal(zoneAt(0.5, 0.5), 4);
  assert.equal(zoneAt(0.9, 0.9), 8);
  assert.equal(zoneAt(0.9, 0.1), 2);
});

test('zoneAt clamps taps on or outside the edges', 'negative', () => {
  assert.equal(zoneAt(1, 1), 8);
  assert.equal(zoneAt(-0.2, 1.5), 6);
  assert.equal(zoneAt(0, 0), 0);
});

test('every tap action has a label, and new settings have defaults', 'positive', () => {
  TAP_ACTIONS.forEach(([id, label]) => assert.ok(id && label, id));
  assert.equal(DEFAULT_READER_SETTINGS.tapZones, null);
  assert.ok(PAGE_ANIMATIONS.some(([id]) => id === DEFAULT_READER_SETTINGS.pageAnimation));
});

test('page turn keyframes slide in from the turn direction', 'positive', () => {
  assert.equal(pageTurnKeyframes('slide', 1)[0].transform, 'translateX(40px)');
  assert.equal(pageTurnKeyframes('slide', -1)[0].transform, 'translateX(-40px)');
  assert.equal(pageTurnKeyframes('fade', 1)[1].opacity, 1);
});

test('no keyframes for "none" or an unknown style', 'negative', () => {
  assert.deepEqual(pageTurnKeyframes('none', 1), []);
  assert.deepEqual(pageTurnKeyframes('curl', 1), []);
  assert.deepEqual(pageTurnKeyframes(undefined, -1), []);
});
