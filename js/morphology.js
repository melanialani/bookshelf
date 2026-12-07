// Turns a word as it appears in a book into the base forms a dictionary lists.
// Pure (no DOM). Irregular forms ("went" -> "go") come from the dictionary data itself;
// this module only handles regular endings, following WordNet's "morphy" rules.

// [ending, replacement] pairs, tried in order (more common first). Example: "studies" -> "study",
// "uses" -> "use", "running" -> "runn" -> "run".
const SUFFIX_RULES = [
  ['ies', 'y'], ['es', 'e'], ['ves', 'f'], ['ves', 'fe'], ['xes', 'x'], ['ches', 'ch'], ['shes', 'sh'], ['ses', 's'],
  ['zes', 'z'], ['men', 'man'], ['es', ''], ['s', ''],
  ['ied', 'y'], ['ed', 'e'], ['ed', ''],
  ['ying', 'ie'], ['ing', 'e'], ['ing', ''],
  ['iest', 'y'], ['est', 'e'], ['est', ''], ['ier', 'y'], ['er', 'e'], ['er', ''],
  ['ily', 'y'], ['ly', ''],
];

const MIN_STEM_LENGTH = 2;
const isDoubledConsonant = (stem) => /([b-df-hj-np-tv-z])\1$/.test(stem);

/**
 * Cleans text picked in a book: trims spaces and punctuation, normalizes curly
 * apostrophes, drops a possessive "'s", and lowercases. Returns '' when nothing is left.
 */
export function cleanWord(text) {
  return String(text || '')
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/'s$/i, '')
    .toLowerCase();
}

/**
 * Possible dictionary words for a cleaned word, most likely first and without duplicates.
 * "running" -> ["running", "runne", "runn", "run"]. The caller tries them in order.
 */
export function baseFormCandidates(word) {
  const candidates = [word];
  SUFFIX_RULES.forEach(([ending, replacement]) => {
    if (!word.endsWith(ending)) return;
    const stem = word.slice(0, -ending.length);
    if (stem.length < MIN_STEM_LENGTH) return;
    candidates.push(stem + replacement);
    // "running" -> "runn" -> "run", "bigger" -> "bigg" -> "big"
    if (replacement === '' && isDoubledConsonant(stem)) candidates.push(stem.slice(0, -1));
  });
  return [...new Set(candidates)];
}
