import { suite, test, assert } from './harness.js';
import { splitSentences, sortVoices, speechOptions } from '../js/tts.js';

suite('tts');

test('splitSentences splits text and keeps positions', 'positive', () => {
  const text = 'Hello there. How are you? Fine!';
  const sentences = splitSentences(text);
  assert.deepEqual(sentences.map((sentence) => sentence.text), ['Hello there.', 'How are you?', 'Fine!']);
  sentences.forEach((sentence) => assert.equal(text.slice(sentence.start, sentence.end), sentence.text));
});

test('splitSentences does not split after abbreviations or initials', 'positive', () => {
  const texts = splitSentences('Mr. Smith met J. Doe. Then left.').map((sentence) => sentence.text);
  assert.deepEqual(texts, ['Mr. Smith met J. Doe.', 'Then left.']);
});

test('splitSentences ignores empty and punctuation-only text', 'negative', () => {
  assert.deepEqual(splitSentences(''), []);
  assert.deepEqual(splitSentences(' ... !! '), []);
  assert.deepEqual(splitSentences('No end mark').map((sentence) => sentence.text), ['No end mark']);
});

test('sortVoices puts English voices first, by name', 'positive', () => {
  const voices = [{ name: 'B', lang: 'id-ID' }, { name: 'Z', lang: 'en-US' }, { name: 'A', lang: 'en-GB' }];
  assert.deepEqual(sortVoices(voices).map((voice) => voice.name), ['A', 'Z', 'B']);
  assert.equal(voices[0].name, 'B', 'does not change the original list');
});

test('sortVoices handles no voices', 'negative', () => {
  assert.deepEqual(sortVoices([]), []);
});

test('speechOptions reads the reader settings', 'positive', () => {
  const options = speechOptions({ speechVoice: 'X', speechRate: 1.5, speechPitch: 0.9 });
  assert.deepEqual(options, { voiceName: 'X', rate: 1.5, pitch: 0.9 });
});
