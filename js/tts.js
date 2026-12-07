// Text-to-speech with the device's own voices (Web Speech API).
// Sentences are spoken one at a time: long utterances get cut off on some browsers,
// and short ones let the reader highlight and resume exactly where it stopped.

export const supportsSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window
  && typeof window.SpeechSynthesisUtterance === 'function';

// ---------- Pure helpers (unit-tested) ----------

// Common abbreviations that end with a dot but don't end a sentence.
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'st', 'jr', 'sr', 'prof', 'vs', 'etc', 'e.g', 'i.e', 'no', 'mt', 'fig']);

/**
 * Splits text into sentences and returns their positions: [{ start, end, text }].
 * Positions point into the original text, so callers can map a sentence back to the page.
 */
export function splitSentences(text) {
  const sentences = [];
  const pattern = /[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g;
  let pendingStart = null;
  for (let match = pattern.exec(text); match && match[0]; match = pattern.exec(text)) {
    const chunk = match[0];
    const start = pendingStart ?? match.index;
    const end = match.index + chunk.length;
    const lastWord = chunk.trim().split(/\s+/).pop()?.replace(/[.]+$/, '').toLowerCase();
    const isAbbreviation = chunk.trimEnd().endsWith('.') && (ABBREVIATIONS.has(lastWord) || /^[a-z]$/i.test(lastWord));
    if (isAbbreviation && end < text.length) {
      pendingStart = start; // "Mr." -> keep going, this sentence isn't over
      continue;
    }
    pendingStart = null;
    const raw = text.slice(start, end);
    const leading = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (/[\p{L}\p{N}]/u.test(trimmed)) sentences.push({ start: start + leading, end: start + leading + trimmed.length, text: trimmed });
  }
  return sentences;
}

/** English voices first (by name), then the rest. */
export function sortVoices(voices) {
  const isEnglish = (voice) => /^en\b/i.test(voice.lang);
  return [...voices].sort((a, b) => Number(isEnglish(b)) - Number(isEnglish(a)) || a.name.localeCompare(b.name));
}

/** Speech options from the reader settings (shared by the dictionary and Read aloud). */
export const speechOptions = (readerSettings) => ({
  voiceName: readerSettings.speechVoice,
  rate: readerSettings.speechRate,
  pitch: readerSettings.speechPitch,
});

// ---------- Speaking ----------

/** Voices load asynchronously in Chrome; wait for them once. */
export function loadVoices() {
  if (!supportsSpeech) return Promise.resolve([]);
  const current = speechSynthesis.getVoices();
  if (current.length) return Promise.resolve(sortVoices(current));
  return new Promise((resolve) => {
    const done = () => resolve(sortVoices(speechSynthesis.getVoices()));
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500); // some browsers never fire the event
  });
}

/**
 * Speaks one piece of text. Resolves true when it finished, false when it was stopped.
 * @param options { voiceName, rate, pitch, lang }
 */
export function speak(text, { voiceName = null, rate = 1, pitch = 1, lang = 'en-US' } = {}) {
  if (!supportsSpeech) return Promise.resolve(false);
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = voiceName && speechSynthesis.getVoices().find((item) => item.name === voiceName);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || lang;
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.onend = () => resolve(true);
    utterance.onerror = () => resolve(false);
    speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking() {
  if (supportsSpeech) speechSynthesis.cancel();
}
