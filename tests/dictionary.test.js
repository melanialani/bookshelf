import { suite, test, assert } from './harness.js';
import { shardKey, buildEntry, findEntries } from '../js/dictionary.js';

suite('dictionary');

// Fake records in the compact build format:
// { p: IPA, s: [[pos, definition, examples, synonyms, antonyms]], f: base forms }
const RECORDS = {
  go: { p: 'ɡəʊ', s: [['v', 'move', ['go home'], ['travel'], ['stay']]] },
  went: { f: ['go'] },
  study: { s: [['n', 'a room for reading'], ['v', 'learn']] },
  running: { s: [['n', 'the act of running']] },
  run: { s: [['v', 'move fast']] },
};
const fakeGetRecord = async (word) => RECORDS[word] || null;

test('shardKey uses the first two letters', 'positive', () => {
  assert.equal(shardKey('Apple'), 'ap');
  assert.equal(shardKey('a'), 'a_');
});

test('shardKey maps other characters to "_"', 'negative', () => {
  assert.equal(shardKey('3d'), '_d');
  assert.equal(shardKey("o'clock"), 'o_');
  assert.equal(shardKey('élan'), '_l');
});

test('buildEntry groups senses by part of speech', 'positive', () => {
  const entry = buildEntry('study', RECORDS.study);
  assert.deepEqual(entry.groups.map((group) => group.label), ['noun', 'verb']);
  assert.equal(entry.groups[1].senses[0].definition, 'learn');
  assert.deepEqual(entry.groups[0].senses[0].synonyms, []);
});

test('buildEntry handles a record without senses or pronunciation', 'negative', () => {
  const entry = buildEntry('went', RECORDS.went);
  assert.equal(entry.pronunciation, null);
  assert.deepEqual(entry.groups, []);
});

test('findEntries follows irregular forms and base forms', 'positive', async () => {
  assert.deepEqual((await findEntries('went', fakeGetRecord)).map((entry) => entry.word), ['go']);
  assert.deepEqual((await findEntries('Running,', fakeGetRecord)).map((entry) => entry.word), ['running', 'run']);
  assert.deepEqual((await findEntries('studies', fakeGetRecord)).map((entry) => entry.word), ['study']);
});

test('findEntries returns nothing for unknown or empty text', 'negative', async () => {
  assert.deepEqual(await findEntries('qwzx', fakeGetRecord), []);
  assert.deepEqual(await findEntries('  ', fakeGetRecord), []);
});
