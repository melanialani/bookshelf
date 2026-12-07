import { suite, test, assert } from './harness.js';
import {
  newRule, validateRule, compileRules, applyRulesToText, applyRulesToDocument, ruleApplies, saveRule, deleteRule, RULE_SCOPE_ALL,
} from '../js/replace-rules.js';
import { state } from '../js/state.js';

suite('replace-rules');

const rule = (fields) => ({ ...newRule(), ...fields });
const run = (rules, text, bookId = 'b1') => applyRulesToText(text, compileRules(rules, bookId));

test('plain replacement is case-insensitive by default', 'positive', () => {
  assert.equal(run([rule({ find: 'colour', replace: 'color' })], 'Colour and colour'), 'color and color');
});

test('match case only replaces exact case', 'positive', () => {
  assert.equal(run([rule({ find: 'Mr', replace: 'Mister', caseSensitive: true })], 'Mr mr'), 'Mister mr');
});

test('whole word skips matches inside words (unicode aware)', 'positive', () => {
  assert.equal(run([rule({ find: 'cat', replace: 'dog', wholeWord: true })], 'cat category café-cat'), 'dog category café-dog');
});

test('regex replacement supports groups', 'positive', () => {
  assert.equal(run([rule({ find: '(\\d+)-(\\d+)', replace: '$2/$1', regex: true })], '12-34'), '34/12');
});

test('plain replacement treats $ literally', 'positive', () => {
  assert.equal(run([rule({ find: 'price', replace: '$1 cost' })], 'price'), '$1 cost');
});

test('rules apply in order', 'positive', () => {
  assert.equal(run([rule({ find: 'a', replace: 'b' }), rule({ find: 'b', replace: 'c' })], 'a'), 'c');
});

test('scope: book rules only apply to that book; disabled rules never apply', 'negative', () => {
  const bookRule = rule({ find: 'x', replace: 'y', scope: 'b2' });
  const off = rule({ find: 'x', replace: 'z', enabled: false });
  assert.equal(run([bookRule, off], 'x', 'b1'), 'x');
  assert.equal(run([bookRule, off], 'x', 'b2'), 'y');
  assert.ok(ruleApplies(rule({ find: 'x', scope: RULE_SCOPE_ALL }), 'any'));
});

test('validation rejects empty find, bad regex, and empty matches', 'negative', () => {
  assert.equal(validateRule(rule({ find: '' })), 'Enter the text to find.');
  assert.ok(/Invalid pattern/.test(validateRule(rule({ find: '(abc', regex: true }))));
  assert.ok(/matches empty text/.test(validateRule(rule({ find: 'a*', regex: true }))));
  assert.equal(validateRule(rule({ find: '(abc', regex: false })), null);
});

test('invalid rules are skipped instead of breaking the book', 'negative', () => {
  assert.equal(run([rule({ find: '[', regex: true, replace: 'x' }), rule({ find: 'ok', replace: 'fine' })], 'ok'), 'fine');
});

test('document replacement changes text but not markup, scripts or styles', 'positive', () => {
  const doc = new DOMParser().parseFromString(
    '<html><head><style>.colour{}</style></head><body><p class="colour">colour <b>colour</b></p><script>var colour;</script></body></html>',
    'text/html',
  );
  const changed = applyRulesToDocument(doc, compileRules([rule({ find: 'colour', replace: 'color' })], 'b1'));
  assert.equal(changed, 2);
  assert.equal(doc.querySelector('p').className, 'colour');
  assert.equal(doc.querySelector('p').textContent, 'color color');
  assert.ok(doc.querySelector('script').textContent.includes('colour'));
  assert.ok(doc.querySelector('style').textContent.includes('colour'));
});

test('document replacement with no rules does nothing', 'negative', () => {
  const doc = new DOMParser().parseFromString('<p>text</p>', 'text/html');
  assert.equal(applyRulesToDocument(doc, []), 0);
  assert.equal(applyRulesToDocument(null, compileRules([rule({ find: 'a' })], 'b1')), 0);
});

test('saveRule stores, updates and deleteRule removes', 'positive', async () => {
  const item = rule({ find: 'teh', replace: 'the' });
  await saveRule(item);
  await saveRule({ ...item, replace: 'THE' });
  assert.equal(state.settings.replaceRules.length, 1);
  assert.equal(state.settings.replaceRules[0].replace, 'THE');
  await deleteRule(item.id);
  assert.equal(state.settings.replaceRules.length, 0);
});

test('saveRule refuses an invalid rule', 'negative', async () => {
  await assert.rejects(() => saveRule(rule({ find: '' })), /Enter the text/);
  assert.equal(state.settings.replaceRules.length, 0);
});
