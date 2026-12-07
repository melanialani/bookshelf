// Vocabulary window: saved dictionary words as a list (search, export, delete) and as flashcards.

import {
  h, openModal, tabs, setChildren, confirmDialog, toast, downloadBlob, isFinePointer,
} from './ui.js';
import { icon } from './icons.js';
import { state } from './state.js';
import { toneStyle, posTone } from './colors.js';
import { formatNumber, formatDate } from './format.js';
import { supportsSpeech } from './tts.js';
import {
  listVocabulary, removeWord, recordReview, flashcardOrder, vocabularyToCsv,
} from './vocabulary.js';
import { openDictionary, pronounceWord } from './dictionary-view.js';

const EMPTY_TEXT = 'No saved words yet. In a book, select a word, tap Define, then tap the star to save it.';

const posLabel = (pos) => (pos ? h('span', { class: 'pos-label toned', style: toneStyle(posTone(pos)) }, pos) : null);

const speakButton = (word) => (supportsSpeech ? h('button', {
  class: 'icon-btn', type: 'button', 'aria-label': `Pronounce ${word}`, title: 'Pronounce', onclick: () => pronounceWord(word),
}, icon('volume', 18)) : null);

export async function openVocabulary() {
  let items = await listVocabulary();
  let query = '';
  let deck = null; // flashcard session: { cards, index, isRevealed, known, learning }

  const reload = async () => {
    items = await listVocabulary();
    view.render();
  };

  // ---------- List ----------

  async function confirmRemove(item) {
    const confirmed = await confirmDialog({
      title: 'Delete word',
      message: `Delete “${item.word}” from your vocabulary? Its review history is lost.`,
    });
    if (!confirmed) return;
    await removeWord(item.word); // the change listener below refreshes the list
    toast(`“${item.word}” deleted.`);
  }

  const wordRow = (item) => h('div', { class: `vocab-row ${item.known ? 'is-known' : ''}` },
    h('div', { class: 'vocab-main' },
      h('div', { class: 'vocab-head' },
        h('button', {
          class: 'vocab-word link', type: 'button', title: 'Open in dictionary', onclick: () => openDictionary({ query: item.word }),
        }, item.word),
        posLabel(item.pos),
        item.known ? h('span', { class: 'badge badge-ok' }, icon('check', 14), 'Known') : null),
      item.definition ? h('p', { class: 'vocab-definition' }, item.definition) : null,
      item.sentence ? h('p', { class: 'vocab-sentence' }, `“${item.sentence}”`) : null,
      h('p', { class: 'vocab-meta' }, [item.bookTitle, `Added ${formatDate(item.addedAt)}`].filter(Boolean).join(' · '))),
    h('div', { class: 'vocab-actions' },
      speakButton(item.word),
      h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': `Delete ${item.word}`, title: 'Delete', onclick: () => confirmRemove(item),
      }, icon('trash', 18))));

  function renderList() {
    deck = null; // coming back to Flashcards starts a new round
    const search = h('input', {
      class: 'input', type: 'search', placeholder: 'Search words', value: query, 'aria-label': 'Search words',
    });
    const rows = h('div', { class: 'vocab-list' });
    const count = h('span', { class: 'muted' });
    const fill = () => {
      const text = query.toLowerCase();
      const shown = text
        ? items.filter((item) => `${item.word} ${item.definition}`.toLowerCase().includes(text))
        : items;
      count.textContent = `${formatNumber(shown.length)} of ${formatNumber(items.length)} words`;
      setChildren(rows, shown.length ? shown.map(wordRow) : h('p', { class: 'hint empty-list' }, items.length ? 'No words match.' : EMPTY_TEXT));
    };
    search.addEventListener('input', () => {
      query = search.value.trim();
      fill();
    });
    fill();
    if (isFinePointer() && items.length) setTimeout(() => search.focus(), 30);
    return h('div', { class: 'vocab' },
      items.length ? h('div', { class: 'vocab-toolbar' }, search,
        h('button', { class: 'btn', type: 'button', onclick: exportCsv }, icon('download', 18), 'Export CSV')) : null,
      items.length ? count : null,
      rows);
  }

  function exportCsv() {
    // Byte order mark: Excel opens the file as UTF-8 (accents, curly quotes).
    downloadBlob(new Blob(['﻿', vocabularyToCsv(items)], { type: 'text/csv' }), 'vocabulary.csv');
  }

  // ---------- Flashcards ----------

  const startDeck = () => {
    deck = {
      cards: flashcardOrder(items), index: 0, isRevealed: false, known: 0, learning: 0,
    };
  };

  async function answer(isKnown) {
    const card = deck.cards[deck.index];
    await recordReview(card, isKnown);
    if (isKnown) deck.known += 1;
    else deck.learning += 1;
    deck.index += 1;
    deck.isRevealed = false;
    items = await listVocabulary();
    view.render();
  }

  function renderFlashcards() {
    if (!items.length) return h('p', { class: 'hint empty-list' }, EMPTY_TEXT);
    if (!deck) startDeck();
    const total = deck.cards.length;

    if (deck.index >= total) {
      return h('div', { class: 'flashcard-done' },
        h('div', { class: 'flashcard-done-icon' }, icon('circleCheck', 40)),
        h('h3', {}, 'Round finished'),
        h('div', { class: 'flashcard-score' },
          h('span', { class: 'score toned', style: toneStyle('green') }, h('strong', { class: 'num' }, formatNumber(deck.known)), 'known'),
          h('span', { class: 'score toned', style: toneStyle('amber') }, h('strong', { class: 'num' }, formatNumber(deck.learning)), 'still learning')),
        h('button', {
          class: 'btn primary',
          type: 'button',
          onclick: () => {
            startDeck();
            view.render();
          },
        }, icon('refresh', 18), 'Practice again'));
    }

    const card = deck.cards[deck.index];
    const reveal = () => {
      deck.isRevealed = true;
      view.render();
    };
    return h('div', { class: 'flashcards' },
      h('div', { class: 'flashcard-progress' },
        h('span', { class: 'num' }, `${formatNumber(deck.index + 1)} of ${formatNumber(total)}`),
        h('div', { class: 'progress-track' }, h('div', { class: 'progress-fill', style: `width:${(deck.index / total) * 100}%` }))),
      h('div', { class: `flashcard ${deck.isRevealed ? 'is-revealed' : ''}`, style: toneStyle(posTone(card.pos)) },
        h('div', { class: 'flashcard-word' }, card.word, speakButton(card.word)),
        posLabel(card.pos),
        deck.isRevealed
          ? [
            h('p', { class: 'flashcard-definition' }, card.definition || 'No definition saved.'),
            card.sentence ? h('p', { class: 'vocab-sentence' }, `“${card.sentence}”`) : null,
          ]
          : h('button', { class: 'btn primary flashcard-reveal', type: 'button', onclick: reveal }, 'Show meaning')),
      deck.isRevealed ? h('div', { class: 'flashcard-answers' },
        h('button', { class: 'btn answer-learning', type: 'button', onclick: () => answer(false) }, icon('refresh', 18), 'Still learning'),
        h('button', { class: 'btn answer-known', type: 'button', onclick: () => answer(true) }, icon('check', 18), 'I know it')) : null);
  }

  // ---------- Window ----------

  const view = tabs([
    { id: 'list', label: 'Words', render: renderList },
    { id: 'cards', label: 'Flashcards', render: renderFlashcards },
  ]);

  const unsubscribe = state.onChange((topic) => {
    if (topic === 'vocabulary' && view.active === 'list') reload(); // e.g. a word saved from the dictionary on top
  });

  openModal({
    title: 'Vocabulary',
    className: 'modal-tall',
    body: view.root,
    onClose: unsubscribe,
  });
}
