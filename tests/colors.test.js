import { suite, test, assert } from './harness.js';
import {
  PALETTE, colorForName, posTone, toneStyle,
} from '../js/colors.js';
import { categoryTone, NO_CATEGORY } from '../js/categories.js';
import { FAVORITES_ID } from '../js/state.js';

suite('colors');

test('colorForName is stable and always in the palette', 'positive', () => {
  assert.equal(colorForName('Fantasy'), colorForName('Fantasy'));
  ['a', 'History', 'Sci-Fi', 'ñ', '12345'].forEach((name) => assert.ok(PALETTE.includes(colorForName(name)), name));
});

test('colorForName handles empty names', 'negative', () => {
  assert.ok(PALETTE.includes(colorForName('')));
  assert.equal(colorForName(null), colorForName(''));
});

test('posTone gives each part of speech its color', 'positive', () => {
  assert.equal(posTone('noun'), 'blue');
  assert.equal(posTone('verb'), 'green');
});

test('posTone falls back for unknown labels', 'negative', () => {
  assert.equal(posTone('s'), 'teal');
  assert.equal(posTone(undefined), 'teal');
});

test('toneStyle sets both tone variables', 'positive', () => {
  assert.equal(toneStyle('red'), '--tone:var(--c-red);--tone-soft:var(--c-red-soft)');
});

test('categoryTone keeps fixed colors for built-in categories', 'positive', () => {
  assert.equal(categoryTone(FAVORITES_ID), 'pink');
  assert.equal(categoryTone(NO_CATEGORY), 'teal');
  assert.equal(categoryTone(null), 'teal');
  assert.equal(categoryTone('c-123'), colorForName('c-123'));
});
