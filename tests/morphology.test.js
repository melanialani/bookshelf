import { suite, test, assert } from './harness.js';
import { cleanWord, baseFormCandidates } from '../js/morphology.js';

suite('morphology');

test('cleanWord trims punctuation, possessives and case', 'positive', () => {
  assert.equal(cleanWord('  Running, '), 'running');
  assert.equal(cleanWord('“Hello!”'), 'hello');
  assert.equal(cleanWord('John’s'), 'john');
  assert.equal(cleanWord('ice  cream'), 'ice cream');
});

test('cleanWord returns empty text for nothing useful', 'negative', () => {
  assert.equal(cleanWord(''), '');
  assert.equal(cleanWord(null), '');
  assert.equal(cleanWord(' ... '), '');
});

test('baseFormCandidates finds regular base forms', 'positive', () => {
  assert.ok(baseFormCandidates('studies').includes('study'));
  assert.ok(baseFormCandidates('running').includes('run'));
  assert.ok(baseFormCandidates('boxes').includes('box'));
  assert.ok(baseFormCandidates('wolves').includes('wolf'));
  assert.ok(baseFormCandidates('happily').includes('happy'));
  assert.equal(baseFormCandidates('running')[0], 'running', 'the word itself comes first');
});

test('baseFormCandidates has no duplicates and keeps short stems out', 'negative', () => {
  const list = baseFormCandidates('goes');
  assert.equal(list.length, new Set(list).size);
  assert.deepEqual(baseFormCandidates('is'), ['is']);
  assert.deepEqual(baseFormCandidates('cat'), ['cat']);
});
