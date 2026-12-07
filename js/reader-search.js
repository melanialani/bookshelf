// Full-text search inside the open book (all chapters), with text replacement
// rules applied so results match what is shown.

import { h, setChildren } from './ui.js';
import { icon } from './icons.js';
import { formatNumber } from './format.js';
import { applyRulesToDocument } from './replace-rules.js';

export const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 300;
const HIT_STYLE = { fill: '#ff9800', 'fill-opacity': '0.45' };

let lastQuery = '';
let lastResults = [];
let lastStatus = '';
let controller = null;
let hitCfi = null;

export function resetSearch() {
  controller?.abort();
  lastQuery = '';
  lastResults = [];
  lastStatus = '';
  hitCfi = null;
}

function highlightExcerpt(excerpt, query) {
  const parts = excerpt.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return parts.map((part, index) => (index % 2 ? h('mark', {}, part) : part));
}

function showHit(api, cfi) {
  const { rendition } = api.session;
  if (hitCfi) rendition.annotations.remove(hitCfi, 'highlight');
  hitCfi = cfi;
  rendition.annotations.add('highlight', cfi, {}, null, 'wr-search-hit', HIT_STYLE);
}

async function runSearch(api, query, ui) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  lastQuery = query;
  lastResults = [];
  const { epub, compiledRules } = api.session;
  const sections = epub.spine.spineItems;

  for (let i = 0; i < sections.length && lastResults.length < MAX_RESULTS; i += 1) {
    if (signal.aborted) return;
    ui.setStatus(`Searching… section ${formatNumber(i + 1)} of ${formatNumber(sections.length)}`);
    const section = sections[i];
    try {
      // eslint-disable-next-line no-await-in-loop
      await section.load(epub.load.bind(epub));
      applyRulesToDocument(section.document, compiledRules);
      const chapter = api.chapterLabel(section.href);
      section.find(query).forEach((result) => lastResults.push({ ...result, chapter }));
      section.unload();
    } catch (error) {
      console.warn('Search skipped a section', error);
    }
    if (signal.aborted) return;
    ui.renderResults();
  }
  const count = lastResults.length;
  ui.setStatus(count
    ? `${formatNumber(count)}${count >= MAX_RESULTS ? '+' : ''} results`
    : `No results for “${query}”.`);
}

export function renderSearchPanel(api, initialQuery = null) {
  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Search in this book…', value: initialQuery ?? lastQuery, 'aria-label': 'Search text',
  });
  const status = h('div', { class: 'search-status hint' }, lastStatus);
  const results = h('div', { class: 'search-results' });

  const ui = {
    setStatus(text) {
      lastStatus = text;
      status.textContent = text;
    },
    renderResults() {
      const query = lastQuery;
      setChildren(results, lastResults.map((result) => h('button', {
        class: 'search-result',
        type: 'button',
        onclick: () => {
          api.closePanels();
          api.display(result.cfi).then(() => showHit(api, result.cfi));
        },
      },
      result.chapter ? h('span', { class: 'search-chapter' }, result.chapter) : null,
      h('span', { class: 'search-excerpt' }, highlightExcerpt(result.excerpt.trim(), query)))));
    },
  };

  const submit = () => {
    const query = input.value.trim();
    if (query.length < MIN_QUERY_LENGTH) {
      controller?.abort();
      lastResults = [];
      ui.renderResults();
      ui.setStatus(`Type at least ${MIN_QUERY_LENGTH} characters.`);
      return;
    }
    runSearch(api, query, ui);
  };

  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit(); });
  ui.renderResults();
  if (initialQuery && initialQuery !== lastQuery) submit();
  setTimeout(() => input.focus(), 60);

  return h('div', { class: 'search-panel' },
    h('div', { class: 'search-form' }, input,
      h('button', { class: 'btn primary', type: 'button', onclick: submit }, icon('search', 18), 'Search')),
    status,
    results);
}
