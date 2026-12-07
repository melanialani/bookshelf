// Dictionary window: look up a word, hear it, and save it to the vocabulary list.
// Opened from the reader (selected text) and from the library menu.

import {
  h, openModal, toast, setChildren, isFinePointer,
} from './ui.js';
import { icon } from './icons.js';
import { state } from './state.js';
import { toneStyle, posTone } from './colors.js';
import { formatNumber } from './format.js';
import { findEntries, DICTIONARY_CREDIT } from './dictionary.js';
import {
  supportsSpeech, speak, stopSpeaking, speechOptions,
} from './tts.js';
import {
  getWord, saveWord, removeWord, restoreWord,
} from './vocabulary.js';

const SENSES_SHOWN = 4; // per part of speech, before "Show more"

const OFFLINE_MESSAGE = 'The dictionary could not be loaded. Connect to the internet once, '
  + 'or download the whole dictionary in Settings to use it offline.';

/** Says one word with the reader's voice settings (dictionary and vocabulary list). */
export function pronounceWord(word) {
  stopSpeaking();
  speak(word, speechOptions(state.settings.reader));
}

/**
 * @param query     word to look up right away (optional)
 * @param sentence  sentence the word came from, saved with the word
 * @param book      book the word came from ({ id, title })
 */
export function openDictionary({ query = '', sentence = '', book = null } = {}) {
  const history = []; // words looked up before the current one (for Back)
  let current = '';

  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Type an English word', value: query, 'aria-label': 'Word',
  });
  const backButton = h('button', {
    class: 'icon-btn', type: 'button', 'aria-label': 'Back', title: 'Back', hidden: true, onclick: () => goBack(),
  }, icon('back', 20));
  const results = h('div', { class: 'dict-results', 'aria-live': 'polite' });
  const form = h('form', { class: 'dict-search' }, backButton, input,
    h('button', { class: 'btn primary', type: 'submit' }, icon('search', 18), 'Look up'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    lookUp(input.value, { remember: true });
  });

  const credit = h('p', { class: 'dict-credit' }, 'Definitions: ',
    h('a', { href: DICTIONARY_CREDIT.url, target: '_blank', rel: 'noopener' }, DICTIONARY_CREDIT.name), ' · ',
    h('a', { href: DICTIONARY_CREDIT.licenseUrl, target: '_blank', rel: 'noopener' }, DICTIONARY_CREDIT.license));

  openModal({
    title: 'Dictionary',
    className: 'modal-tall',
    body: h('div', { class: 'dict' }, form, results, credit),
    onClose: stopSpeaking,
  });

  const showMessage = (text, className = 'hint') => setChildren(results, h('p', { class: `dict-message ${className}` }, text));

  async function lookUp(text, { remember = false } = {}) {
    const word = text.trim();
    if (!word) {
      showMessage('Type a word, or select one in a book and tap Define.');
      return;
    }
    if (remember && current && current !== word) history.push(current);
    current = word;
    input.value = word;
    backButton.hidden = !history.length;
    showMessage('Looking up…');
    try {
      const entries = await findEntries(word);
      if (current !== word) return; // a newer lookup started meanwhile
      if (!entries.length) {
        showMessage(`No entry for “${word}”. Check the spelling. This dictionary has nouns, verbs, adjectives, and adverbs, not words like “the” or “of”.`);
        return;
      }
      setChildren(results, await Promise.all(entries.map((entry) => renderEntry(entry))));
    } catch {
      if (current === word) showMessage(OFFLINE_MESSAGE, 'text-warning');
    }
  }

  function goBack() {
    const previous = history.pop();
    if (previous) lookUp(previous);
  }

  // Synonyms and antonyms are links to their own entries.
  const wordLinks = (label, words) => (words.length ? h('p', { class: 'dict-related' },
    h('span', { class: 'dict-related-label' }, label),
    words.map((word) => h('button', { class: 'chip', type: 'button', onclick: () => lookUp(word, { remember: true }) }, word))) : null);

  const renderSense = (word, sense) => h('li', {},
    h('p', { class: 'dict-definition' }, sense.definition),
    sense.examples.map((example) => h('p', { class: 'dict-example' }, `“${example}”`)),
    wordLinks('Similar', sense.synonyms.filter((synonym) => synonym !== word)),
    wordLinks('Opposite', sense.antonyms));

  // Common words have dozens of senses: show the first few, the rest on request.
  function renderSenses(word, senses) {
    const list = h('ol', { class: 'dict-senses' }, senses.slice(0, SENSES_SHOWN).map((sense) => renderSense(word, sense)));
    const hidden = senses.length - SENSES_SHOWN;
    if (hidden <= 0) return list;
    const more = h('button', {
      class: 'link dict-more',
      type: 'button',
      onclick: () => {
        list.append(...senses.slice(SENSES_SHOWN).map((sense) => renderSense(word, sense)));
        more.remove();
      },
    }, `Show ${formatNumber(hidden)} more`);
    return [list, more];
  }

  async function renderEntry(entry) {
    const saveButton = h('button', { class: 'icon-btn dict-save', type: 'button' });
    const setSaved = (isSaved) => {
      saveButton.classList.toggle('active', isSaved);
      saveButton.replaceChildren(icon('star', 20));
      saveButton.setAttribute('aria-label', isSaved ? 'Remove from vocabulary' : 'Save to vocabulary');
      saveButton.title = saveButton.getAttribute('aria-label');
    };
    setSaved(Boolean(await getWord(entry.word)));
    saveButton.addEventListener('click', () => toggleSaved(entry, setSaved));

    return h('article', { class: 'dict-entry' },
      h('header', { class: 'dict-entry-head' },
        h('div', { class: 'dict-headword' },
          h('h3', { class: 'dict-word' }, entry.word),
          entry.pronunciation ? h('span', { class: 'dict-ipa' }, `/${entry.pronunciation}/`) : null),
        h('div', { class: 'dict-entry-actions' },
          supportsSpeech ? h('button', {
            class: 'icon-btn', type: 'button', 'aria-label': `Pronounce ${entry.word}`, title: 'Pronounce', onclick: () => pronounceWord(entry.word),
          }, icon('volume', 20)) : null,
          saveButton)),
      entry.groups.map((group) => h('section', { class: 'dict-group', style: toneStyle(posTone(group.label)) },
        h('span', { class: 'pos-label toned' }, group.label),
        renderSenses(entry.word, group.senses))));
  }

  async function toggleSaved(entry, setSaved) {
    const existing = await getWord(entry.word);
    if (existing) {
      await removeWord(entry.word);
      setSaved(false);
      // Like bookmarks: removing one word is quick to redo, so Undo replaces a confirm dialog.
      toast(`“${entry.word}” removed from vocabulary.`, {
        action: {
          label: 'Undo',
          onClick: async () => {
            await restoreWord(existing);
            setSaved(true);
          },
        },
      });
      return;
    }
    const firstGroup = entry.groups[0];
    await saveWord({
      word: entry.word,
      pos: firstGroup?.label || '',
      definition: firstGroup?.senses[0]?.definition || '',
      sentence,
      book,
    });
    setSaved(true);
    toast(`“${entry.word}” saved to vocabulary.`);
  }

  lookUp(query);
  if (!query && isFinePointer()) setTimeout(() => input.focus(), 30);
}
