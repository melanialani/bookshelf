// Sentences of a book page (chapter document) as DOM ranges.
// Used by Read aloud (to highlight and follow along) and by the dictionary (example sentence).

import { splitSentences } from './tts.js';

// Elements whose text forms its own run of sentences (a heading never runs into the next paragraph).
const BLOCK_SELECTOR = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dd, dt, figcaption, pre, div, section, body';
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);

// Text nodes of the document, grouped by the block they belong to, in reading order.
function textGroups(doc) {
  const groups = [];
  let currentBlock = null;
  const walker = doc.createTreeWalker(doc.body || doc.documentElement, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (SKIPPED_TAGS.has(node.parentElement?.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const block = node.parentElement?.closest(BLOCK_SELECTOR) || null;
    if (block !== currentBlock || !groups.length) {
      groups.push([]);
      currentBlock = block;
    }
    groups[groups.length - 1].push(node);
  }
  return groups;
}

// Finds the text node and offset for a character position in a group.
// `isEnd` keeps an end position inside the node it ends in (not at the start of the next one).
function locate(nodes, position, isEnd) {
  let remaining = position;
  for (const node of nodes) {
    const { length } = node.data;
    if (remaining < length || (isEnd && remaining === length)) return [node, remaining];
    remaining -= length;
  }
  const last = nodes[nodes.length - 1];
  return [last, last.data.length];
}

/** All sentences of a document: [{ text, range }]. */
export function sentenceRanges(doc) {
  const sentences = [];
  textGroups(doc).forEach((nodes) => {
    const text = nodes.map((node) => node.data).join('');
    splitSentences(text).forEach((sentence) => {
      const range = doc.createRange();
      range.setStart(...locate(nodes, sentence.start, false));
      range.setEnd(...locate(nodes, sentence.end, true));
      sentences.push({ text: sentence.text.replace(/\s+/g, ' '), range });
    });
  });
  return sentences;
}

/** Index of the first sentence that ends after the given point (node, offset); -1 if none. */
export function firstSentenceAfter(sentences, node, offset) {
  const point = node.ownerDocument.createRange();
  point.setStart(node, offset);
  return sentences.findIndex(({ range }) => point.comparePoint(range.endContainer, range.endOffset) > 0);
}

/** The sentence that contains the start of `range` (empty string when not found). */
export function sentenceAround(range) {
  const doc = range.startContainer.ownerDocument;
  const sentence = sentenceRanges(doc).find((item) => item.range.isPointInRange(range.startContainer, range.startOffset));
  return sentence ? sentence.text : '';
}
