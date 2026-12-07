// Offline English dictionary built from Open English WordNet (see tools/build_dictionary.py).
// Data lives in data/dict/<shard>.json, one file per first two letters. Files are fetched
// on first use and kept in their own Cache Storage cache, so lookups work offline afterwards.

import { cleanWord, baseFormCandidates } from './morphology.js';

const DICT_PATH = './data/dict/';
// Bump when data/dict is rebuilt, so phones download the new files.
const CACHE_NAME = 'web-reader-dict-2025';
const MAX_ENTRIES = 3;
const MAX_SHARDS_IN_MEMORY = 24;

export const POS_LABELS = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' };

// Shown under every lookup (the license requires attribution).
export const DICTIONARY_CREDIT = {
  name: 'Open English WordNet 2025',
  url: 'https://en-word.net/',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

const shardPromises = new Map();

// ---------- Pure helpers (unit-tested) ----------

/** First two letters of the word; anything else becomes "_". Must match shard_key() in the build script. */
export function shardKey(word) {
  const letters = [...word.toLowerCase().slice(0, 2)].map((char) => (char >= 'a' && char <= 'z' ? char : '_'));
  return letters.join('').padEnd(2, '_');
}

/** Turns a compact record ({ p, s, f }) into an entry grouped by part of speech. */
export function buildEntry(word, record) {
  const groups = [];
  (record.s || []).forEach(([pos, definition, examples = [], synonyms = [], antonyms = []]) => {
    let group = groups.find((item) => item.pos === pos);
    if (!group) {
      group = { pos, label: POS_LABELS[pos] || pos, senses: [] };
      groups.push(group);
    }
    group.senses.push({ definition, examples, synonyms, antonyms });
  });
  return { word, pronunciation: record.p || null, groups };
}

/**
 * Finds dictionary entries for text picked in a book.
 * Tries the word itself, then regular base forms ("studies" -> "study"), and follows irregular
 * forms ("went" -> "go"). Returns up to 3 distinct entries: the word itself first, then base forms.
 * @param getRecord async (word) => record | null   (injected so tests can use fake data)
 */
export async function findEntries(text, getRecord = getWordRecord) {
  const query = cleanWord(text);
  if (!query) return [];
  const entries = [];
  const seen = new Set();
  const addEntry = async (word, knownRecord) => {
    if (seen.has(word) || entries.length >= MAX_ENTRIES) return;
    seen.add(word);
    const record = knownRecord || await getRecord(word);
    if (record?.s?.length) entries.push(buildEntry(word, record));
  };

  for (const candidate of baseFormCandidates(query)) {
    // eslint-disable-next-line no-await-in-loop
    const record = await getRecord(candidate);
    if (!record) continue;
    // eslint-disable-next-line no-await-in-loop
    await addEntry(candidate, record);
    for (const base of record.f || []) await addEntry(base); // eslint-disable-line no-await-in-loop
    if (entries.length >= MAX_ENTRIES) break;
  }
  return entries;
}

// ---------- Data loading ----------

// Returns the stored response for a dictionary file, downloading and storing it first if needed.
// Null when the file doesn't exist (no words start with those letters).
async function getCachedResponse(fileName) {
  const url = new URL(DICT_PATH + fileName, document.baseURI).href;
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(url);
  if (cached) return cached;
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Dictionary file ${fileName} could not be loaded (${response.status}).`);
  await cache.put(url, response.clone());
  return response;
}

async function fetchJson(fileName) {
  const response = await getCachedResponse(fileName);
  return response ? response.json() : null;
}

function loadShard(key) {
  if (!shardPromises.has(key)) {
    const promise = fetchJson(`${key}.json`).catch((error) => {
      shardPromises.delete(key); // allow a retry, e.g. after going back online
      throw error;
    });
    shardPromises.set(key, promise);
    // Keep only the most recently opened files in memory (Map keeps insertion order).
    if (shardPromises.size > MAX_SHARDS_IN_MEMORY) shardPromises.delete(shardPromises.keys().next().value);
  }
  return shardPromises.get(key);
}

export async function getWordRecord(word) {
  const shard = await loadShard(shardKey(word));
  return shard?.[word] || null;
}

/** Source, license, word count and shard list (data/dict/meta.json). */
export const getDictionaryInfo = () => fetchJson('meta.json');

/** How many dictionary files are already stored for offline use. */
export async function countDownloadedShards() {
  const cache = await caches.open(CACHE_NAME);
  const keys = await cache.keys();
  return keys.filter((request) => !request.url.endsWith('/meta.json')).length;
}

/** Removes the downloaded files (they download again on the next lookup). */
export async function clearDownloadedDictionary() {
  shardPromises.clear();
  await caches.delete(CACHE_NAME);
}

/** Downloads every dictionary file so the whole dictionary works offline. */
export async function downloadWholeDictionary({ onProgress, signal } = {}) {
  const { shards } = await getDictionaryInfo();
  for (let i = 0; i < shards.length; i += 1) {
    if (signal?.aborted) return false;
    onProgress?.({ done: i, total: shards.length });
    // Only store the file; parsing all of them would fill the phone's memory.
    await getCachedResponse(`${shards[i]}.json`); // eslint-disable-line no-await-in-loop
  }
  onProgress?.({ done: shards.length, total: shards.length });
  return true;
}
